from __future__ import annotations

import csv
import io
import logging
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError, ConflictError
from app.models import Category, MovementType, Product, Supplier
from app.repositories import product_queries
from app.repositories.product_queries import ProductFilters
from app.schemas.common import SortOrder
from app.schemas.product import (
    CsvImportError,
    CsvImportPreviewRow,
    CsvImportResult,
    ProductSortField,
)
from app.services import stock_service

logger = logging.getLogger(__name__)

MAX_IMPORT_BYTES = 5 * 1024 * 1024
MAX_IMPORT_ROWS = 1000
MAX_IMPORT_PREVIEW_ROWS = 20
MAX_QUANTITY = 1_000_000_000
MAX_MONEY = Decimal("9999999999.99")
MAX_DESCRIPTION_LENGTH = 5000

CSV_HEADERS = [
    "name",
    "sku",
    "barcode",
    "category",
    "supplier",
    "quantity",
    "min_stock",
    "cost_price",
    "selling_price",
    "description",
]
REQUIRED_COLUMNS = {"name", "sku", "category"}
OPTIONAL_COLUMNS = {
    "barcode",
    "supplier",
    "quantity",
    "min_stock",
    "cost_price",
    "selling_price",
    "description",
}
ALLOWED_COLUMNS = REQUIRED_COLUMNS | OPTIONAL_COLUMNS


@dataclass(frozen=True, slots=True)
class _ParsedRow:
    row: int
    name: str
    sku: str
    barcode: str | None
    category_name: str
    category_id: UUID
    supplier_name: str | None
    supplier_id: UUID | None
    quantity: int
    min_stock: int
    cost_price: Decimal
    selling_price: Decimal
    description: str | None


def csv_text(value: str) -> str:
    """Neutralize spreadsheet formula injection while preserving the original text."""
    stripped = value.lstrip()
    if stripped and stripped[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


def format_decimal(value: Decimal) -> str:
    return format(value, "f")


def build_csv(headers: list[str], rows: list[list[str]]) -> str:
    buffer = io.StringIO(newline="")
    buffer.write("\ufeff")
    writer = csv.writer(buffer, lineterminator="\r\n")
    writer.writerow(headers)
    writer.writerows(rows)
    return buffer.getvalue()


def export_products_csv(
    session: Session,
    filters: ProductFilters,
    *,
    sort_by: ProductSortField = "name",
    sort_order: SortOrder = "asc",
) -> str:
    products, _ = product_queries.list_products(
        session,
        filters,
        sort_by=sort_by,
        sort_order=sort_order,
    )
    rows: list[list[str]] = []
    for product in products:
        rows.append(
            [
                csv_text(product.name),
                csv_text(product.sku),
                csv_text(product.barcode or ""),
                csv_text(product.category.name),
                csv_text(product.supplier.company_name if product.supplier else ""),
                str(product.quantity),
                str(product.min_stock),
                format_decimal(product.cost_price),
                format_decimal(product.selling_price),
                csv_text(product.description or ""),
            ]
        )
    return build_csv(CSV_HEADERS, rows)


def import_template_csv() -> str:
    return build_csv(CSV_HEADERS, [])


def _decode_csv(content: bytes) -> str:
    try:
        return content.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            return content.decode("cp1251")
        except UnicodeDecodeError as exc:
            raise AppError(
                400,
                "invalid_encoding",
                "CSV must be encoded as UTF-8 or Windows-1251",
            ) from exc


def _parse_int(
    raw: str,
    default: int,
    field: str,
    row: int,
    errors: list[CsvImportError],
) -> int | None:
    if not raw:
        return default
    try:
        if any(character in raw for character in (".", "e", "E")):
            raise ValueError
        value = int(raw)
    except ValueError:
        errors.append(CsvImportError(row=row, field=field, message="Must be a whole number"))
        return None
    if value < 0:
        errors.append(CsvImportError(row=row, field=field, message="Must not be negative"))
        return None
    if value > MAX_QUANTITY:
        errors.append(CsvImportError(row=row, field=field, message="Value is too large"))
        return None
    return value


def _parse_decimal(
    raw: str,
    field: str,
    row: int,
    errors: list[CsvImportError],
) -> Decimal | None:
    if not raw:
        return Decimal("0.00")
    try:
        value = Decimal(raw)
    except InvalidOperation:
        errors.append(CsvImportError(row=row, field=field, message="Must be a valid number"))
        return None
    if not value.is_finite():
        errors.append(CsvImportError(row=row, field=field, message="Must be a finite number"))
        return None
    if value < 0:
        errors.append(CsvImportError(row=row, field=field, message="Must not be negative"))
        return None
    if value > MAX_MONEY:
        errors.append(CsvImportError(row=row, field=field, message="Value is too large"))
        return None
    try:
        if value != value.quantize(Decimal("0.01")):
            errors.append(
                CsvImportError(
                    row=row,
                    field=field,
                    message="Must have at most 2 decimal places",
                )
            )
            return None
    except InvalidOperation:
        errors.append(CsvImportError(row=row, field=field, message="Must be a valid number"))
        return None
    return value.quantize(Decimal("0.01"))


def _parse_rows(
    session: Session,
    organization_id: UUID,
    content: bytes,
) -> tuple[list[_ParsedRow], list[CsvImportError], int]:
    text = _decode_csv(content)
    reader = csv.DictReader(io.StringIO(text, newline=""))
    raw_headers = reader.fieldnames
    if raw_headers is None:
        raise AppError(400, "empty_csv", "CSV file is empty")
    if any(header is None or not header.strip() for header in raw_headers):
        raise AppError(400, "invalid_csv_header", "CSV header contains an empty column")

    headers = [header.strip().lower().replace(" ", "_") for header in raw_headers]
    if len(headers) != len(set(headers)):
        raise AppError(400, "invalid_csv_header", "CSV header contains duplicate columns")
    missing = REQUIRED_COLUMNS - set(headers)
    if missing:
        raise AppError(
            400,
            "invalid_csv_header",
            "CSV is missing required columns",
            {"missing": sorted(missing)},
        )
    unknown = set(headers) - ALLOWED_COLUMNS
    if unknown:
        raise AppError(
            400,
            "invalid_csv_header",
            "CSV contains unknown columns",
            {"unknown": sorted(unknown)},
        )
    reader.fieldnames = headers

    data_rows: list[tuple[int, dict[str | None, str | list[str] | None]]] = []
    for row in reader:
        has_value = any(
            isinstance(value, str) and value.strip()
            for value in row.values()
            if isinstance(value, str)
        )
        if has_value or None in row:
            data_rows.append((reader.line_num, row))

    if not data_rows:
        raise AppError(400, "empty_csv", "CSV contains no data rows")
    if len(data_rows) > MAX_IMPORT_ROWS:
        raise AppError(
            400,
            "too_many_rows",
            "CSV contains too many rows",
            {"max_rows": MAX_IMPORT_ROWS, "rows": len(data_rows)},
        )

    category_map = {
        name.lower(): category_id
        for name, category_id in session.execute(
            select(Category.name, Category.id).where(Category.organization_id == organization_id)
        ).all()
    }
    supplier_map = {
        name.lower(): supplier_id
        for name, supplier_id in session.execute(
            select(Supplier.company_name, Supplier.id).where(
                Supplier.organization_id == organization_id
            )
        ).all()
    }
    existing_skus = {
        sku.lower()
        for sku in session.scalars(
            select(Product.sku).where(Product.organization_id == organization_id)
        )
    }
    existing_barcodes = {
        barcode
        for barcode in session.scalars(
            select(Product.barcode).where(
                Product.organization_id == organization_id,
                Product.barcode.is_not(None),
            )
        )
        if barcode is not None
    }

    parsed_rows: list[_ParsedRow] = []
    errors: list[CsvImportError] = []
    seen_skus: set[str] = set()
    seen_barcodes: set[str] = set()

    def get_value(row: dict[str | None, str | list[str] | None], key: str) -> str:
        value = row.get(key)
        return value.strip() if isinstance(value, str) else ""

    for row_number, row in data_rows:
        before = len(errors)
        if None in row:
            errors.append(
                CsvImportError(
                    row=row_number,
                    field="row",
                    message="Row has more columns than the header",
                )
            )
            continue

        name = get_value(row, "name")
        if not name:
            errors.append(CsvImportError(row=row_number, field="name", message="Name is required"))
        elif len(name) > 200:
            errors.append(CsvImportError(row=row_number, field="name", message="Name is too long"))

        sku = get_value(row, "sku")
        sku_key = sku.lower()
        if not sku:
            errors.append(CsvImportError(row=row_number, field="sku", message="SKU is required"))
        elif len(sku) > 64:
            errors.append(CsvImportError(row=row_number, field="sku", message="SKU is too long"))
        elif sku_key in existing_skus:
            errors.append(CsvImportError(row=row_number, field="sku", message="SKU already exists"))
        elif sku_key in seen_skus:
            errors.append(
                CsvImportError(row=row_number, field="sku", message="Duplicate SKU in file")
            )
        if sku:
            seen_skus.add(sku_key)

        barcode = get_value(row, "barcode") or None
        if barcode is not None:
            if len(barcode) > 64:
                errors.append(
                    CsvImportError(row=row_number, field="barcode", message="Barcode is too long")
                )
            elif barcode in existing_barcodes:
                errors.append(
                    CsvImportError(
                        row=row_number,
                        field="barcode",
                        message="Barcode already exists",
                    )
                )
            elif barcode in seen_barcodes:
                errors.append(
                    CsvImportError(
                        row=row_number,
                        field="barcode",
                        message="Duplicate barcode in file",
                    )
                )
            seen_barcodes.add(barcode)

        category_name = get_value(row, "category")
        category_id: UUID | None = None
        if not category_name:
            errors.append(
                CsvImportError(row=row_number, field="category", message="Category is required")
            )
        else:
            category_id = category_map.get(category_name.lower())
            if category_id is None:
                errors.append(
                    CsvImportError(
                        row=row_number,
                        field="category",
                        message="Category not found",
                    )
                )

        supplier_name = get_value(row, "supplier") or None
        supplier_id: UUID | None = None
        if supplier_name is not None:
            supplier_id = supplier_map.get(supplier_name.lower())
            if supplier_id is None:
                errors.append(
                    CsvImportError(
                        row=row_number,
                        field="supplier",
                        message="Supplier not found",
                    )
                )

        quantity = _parse_int(
            get_value(row, "quantity"),
            0,
            "quantity",
            row_number,
            errors,
        )
        min_stock = _parse_int(
            get_value(row, "min_stock"),
            0,
            "min_stock",
            row_number,
            errors,
        )
        cost_price = _parse_decimal(
            get_value(row, "cost_price"),
            "cost_price",
            row_number,
            errors,
        )
        selling_price = _parse_decimal(
            get_value(row, "selling_price"),
            "selling_price",
            row_number,
            errors,
        )

        description = get_value(row, "description") or None
        if description is not None and len(description) > MAX_DESCRIPTION_LENGTH:
            errors.append(
                CsvImportError(
                    row=row_number,
                    field="description",
                    message="Description is too long",
                )
            )

        if len(errors) != before:
            continue
        if (
            category_id is None
            or quantity is None
            or min_stock is None
            or cost_price is None
            or selling_price is None
        ):
            continue
        parsed_rows.append(
            _ParsedRow(
                row=row_number,
                name=name,
                sku=sku,
                barcode=barcode,
                category_name=category_name,
                category_id=category_id,
                supplier_name=supplier_name,
                supplier_id=supplier_id,
                quantity=quantity,
                min_stock=min_stock,
                cost_price=cost_price,
                selling_price=selling_price,
                description=description,
            )
        )

    return parsed_rows, errors, len(data_rows)


def _preview(result_rows: list[_ParsedRow]) -> list[CsvImportPreviewRow]:
    return [
        CsvImportPreviewRow(
            row=row.row,
            name=row.name,
            sku=row.sku,
            barcode=row.barcode,
            category=row.category_name,
            supplier=row.supplier_name,
            quantity=row.quantity,
            min_stock=row.min_stock,
            cost_price=row.cost_price,
            selling_price=row.selling_price,
            description=row.description,
        )
        for row in result_rows[:MAX_IMPORT_PREVIEW_ROWS]
    ]


def import_products_csv(
    session: Session,
    *,
    organization_id: UUID,
    user_id: UUID,
    filename: str,
    content: bytes,
    dry_run: bool,
) -> CsvImportResult:
    parsed_rows, errors, total_rows = _parse_rows(session, organization_id, content)
    invalid_rows = total_rows - len(parsed_rows)
    result = CsvImportResult(
        dry_run=dry_run,
        total_rows=total_rows,
        valid_rows=len(parsed_rows),
        invalid_rows=invalid_rows,
        created=0,
        errors=errors,
        preview=_preview(parsed_rows) if dry_run else [],
    )
    if dry_run:
        return result

    if errors:
        raise AppError(
            422,
            "import_validation_failed",
            "CSV validation failed",
            {
                "total_rows": total_rows,
                "valid_rows": len(parsed_rows),
                "invalid_rows": invalid_rows,
                "errors": [error.model_dump() for error in errors],
            },
        )

    safe_filename = Path(filename).name[:200]
    try:
        for parsed in parsed_rows:
            product = Product(
                organization_id=organization_id,
                name=parsed.name,
                sku=parsed.sku,
                barcode=parsed.barcode,
                description=parsed.description,
                category_id=parsed.category_id,
                supplier_id=parsed.supplier_id,
                quantity=0,
                min_stock=parsed.min_stock,
                cost_price=parsed.cost_price,
                selling_price=parsed.selling_price,
            )
            session.add(product)
            session.flush()
            if parsed.quantity > 0:
                product.quantity = parsed.quantity
                stock_service.add_movement_record(
                    session,
                    product=product,
                    movement_type=MovementType.IN,
                    quantity=parsed.quantity,
                    previous_quantity=0,
                    new_quantity=parsed.quantity,
                    reason="CSV import",
                    notes=f"Imported from {safe_filename}",
                    user_id=user_id,
                    supplier_id=product.supplier_id,
                )
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise ConflictError(
            "import_conflict",
            "Products could not be imported because of a concurrent change",
        ) from exc

    logger.info(
        "products.imported",
        extra={
            "organization_id": str(organization_id),
            "user_id": str(user_id),
            "created": len(parsed_rows),
            "filename": safe_filename,
        },
    )
    return CsvImportResult(
        dry_run=False,
        total_rows=total_rows,
        valid_rows=len(parsed_rows),
        invalid_rows=0,
        created=len(parsed_rows),
        errors=[],
        preview=[],
    )
