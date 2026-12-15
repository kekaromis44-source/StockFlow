from __future__ import annotations

import csv
import io

from app.models import Role

from tests.helpers import (
    MANAGER_PASSWORD,
    VIEWER_PASSWORD,
    add_user_to_org,
    auth_headers,
    create_category,
    create_product,
    create_supplier,
    login,
    setup_admin,
)

CSV_HEADER = (
    "name,sku,barcode,category,supplier,quantity,min_stock,cost_price,selling_price,description"
)


def _upload(
    client,
    token: str,
    content: str | bytes,
    *,
    filename: str = "products.csv",
    dry_run: bool | None = None,
):
    data = content.encode("utf-8") if isinstance(content, str) else content
    params = {} if dry_run is None else {"dry_run": str(dry_run).lower()}
    return client.post(
        "/api/v1/products/import",
        headers=auth_headers(token),
        files={"file": (filename, data, "text/csv")},
        params=params,
    )


def _parse_csv(text: str) -> list[list[str]]:
    return list(csv.reader(io.StringIO(text.lstrip("\ufeff"))))


def test_csv_template_and_export_with_formula_protection(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    token = admin["access_token"]
    headers = auth_headers(token)
    category = create_category(client, token, "Electronics")
    supplier = create_supplier(client, token, "Acme Supply")

    template = client.get("/api/v1/products/import-template", headers=headers)
    assert template.status_code == 200
    assert template.headers["content-type"].startswith("text/csv")
    assert "products-import-template.csv" in template.headers["content-disposition"]
    assert template.text.startswith("\ufeff")
    template_rows = _parse_csv(template.text)
    assert template_rows == [
        [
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
    ]

    empty_export = client.get("/api/v1/products/export", headers=headers)
    assert empty_export.status_code == 200
    assert empty_export.text.startswith("\ufeff")
    assert len(_parse_csv(empty_export.text)) == 1

    create_product(
        client,
        token,
        category["id"],
        sku="EXP-1",
        name="Normal Product",
        barcode="900100",
        description='First, "quoted" product',
        initial_quantity=5,
        min_stock=1,
        cost_price="2.50",
        selling_price="4.00",
        supplier_id=supplier["id"],
    )
    create_product(
        client,
        token,
        category["id"],
        sku="EXP-2",
        name="=SUM(A1:A2)",
        description="@cmd",
        initial_quantity=0,
    )

    exported = client.get("/api/v1/products/export", headers=headers)
    assert exported.status_code == 200
    assert exported.headers["content-type"].startswith("text/csv")
    assert "attachment" in exported.headers["content-disposition"]
    assert exported.text.startswith("\ufeff")
    rows = _parse_csv(exported.text)
    assert rows[0][0] == "name"
    assert rows[0][1] == "sku"
    by_sku = {row[1]: row for row in rows[1:]}
    assert by_sku["EXP-1"] == [
        "Normal Product",
        "EXP-1",
        "900100",
        "Electronics",
        "Acme Supply",
        "5",
        "1",
        "2.50",
        "4.00",
        'First, "quoted" product',
    ]
    assert by_sku["EXP-2"][0] == "'=SUM(A1:A2)"
    assert by_sku["EXP-2"][9] == "'@cmd"

    filtered = client.get(
        f"/api/v1/products/export?category_id={category['id']}&status=in_stock",
        headers=headers,
    )
    assert filtered.status_code == 200
    filtered_rows = _parse_csv(filtered.text)
    assert {row[1] for row in filtered_rows[1:]} == {"EXP-1"}

    add_user_to_org(organization_id, "viewer@example.com", VIEWER_PASSWORD, Role.VIEWER)
    viewer_client = new_client()
    viewer_token = login(viewer_client, "viewer@example.com", VIEWER_PASSWORD)["access_token"]
    viewer_export = viewer_client.get(
        "/api/v1/products/export",
        headers=auth_headers(viewer_token),
    )
    assert viewer_export.status_code == 200


def test_csv_import_dry_run_commit_and_permissions(client, new_client):
    admin = setup_admin(client)
    organization_id = admin["user"]["organization_id"]
    token = admin["access_token"]
    headers = auth_headers(token)
    create_category(client, token, "Electronics")
    create_supplier(client, token, "Acme Supply")

    content = (
        CSV_HEADER
        + "\r\n"
        + "Imported One,IMP-001,900001,Electronics,Acme Supply,5,2,10.00,15.00,First import\r\n"
        + "Imported Two,IMP-002,,Electronics,,0,1,3.50,5.00,\r\n"
    )

    dry_run = _upload(client, token, content)
    assert dry_run.status_code == 200, dry_run.text
    dry_body = dry_run.json()
    assert dry_body["dry_run"] is True
    assert dry_body["total_rows"] == 2
    assert dry_body["valid_rows"] == 2
    assert dry_body["invalid_rows"] == 0
    assert dry_body["created"] == 0
    assert dry_body["errors"] == []
    assert len(dry_body["preview"]) == 2
    assert dry_body["preview"][0]["sku"] == "IMP-001"
    assert dry_body["preview"][0]["quantity"] == 5
    assert dry_body["preview"][0]["cost_price"] == "10.00"
    assert dry_body["preview"][0]["supplier"] == "Acme Supply"
    assert dry_body["preview"][0]["category"] == "Electronics"
    assert client.get("/api/v1/products", headers=headers).json()["total"] == 0

    committed = _upload(client, token, content, dry_run=False)
    assert committed.status_code == 200, committed.text
    committed_body = committed.json()
    assert committed_body["dry_run"] is False
    assert committed_body["created"] == 2
    assert committed_body["valid_rows"] == 2
    assert committed_body["invalid_rows"] == 0
    assert committed_body["errors"] == []
    assert committed_body["preview"] == []

    products = client.get("/api/v1/products", headers=headers).json()
    assert products["total"] == 2
    by_sku = {item["sku"]: item for item in products["items"]}
    one = by_sku["IMP-001"]
    two = by_sku["IMP-002"]
    assert one["quantity"] == 5
    assert one["min_stock"] == 2
    assert one["cost_price"] == "10.00"
    assert one["supplier"]["company_name"] == "Acme Supply"
    assert one["status"] == "in_stock"
    assert two["quantity"] == 0
    assert two["supplier"] is None
    assert two["status"] == "out_of_stock"

    movements_one = client.get(
        f"/api/v1/stock-movements?product_id={one['id']}",
        headers=headers,
    ).json()
    assert movements_one["total"] == 1
    movement = movements_one["items"][0]
    assert movement["movement_type"] == "in"
    assert movement["quantity"] == 5
    assert movement["previous_quantity"] == 0
    assert movement["new_quantity"] == 5
    assert movement["reason"] == "CSV import"
    assert "products.csv" in movement["notes"]
    assert movement["supplier"]["company_name"] == "Acme Supply"

    movements_two = client.get(
        f"/api/v1/stock-movements?product_id={two['id']}",
        headers=headers,
    ).json()
    assert movements_two["total"] == 0

    duplicate_dry = _upload(client, token, content)
    assert duplicate_dry.status_code == 200
    duplicate_body = duplicate_dry.json()
    assert duplicate_body["valid_rows"] == 0
    assert duplicate_body["invalid_rows"] == 2
    duplicate_messages = {error["message"] for error in duplicate_body["errors"]}
    assert "SKU already exists" in duplicate_messages
    assert "Barcode already exists" in duplicate_messages

    duplicate_commit = _upload(client, token, content, dry_run=False)
    assert duplicate_commit.status_code == 422
    duplicate_error = duplicate_commit.json()["error"]
    assert duplicate_error["code"] == "import_validation_failed"
    assert duplicate_error["details"]["invalid_rows"] == 2
    assert client.get("/api/v1/products", headers=headers).json()["total"] == 2

    add_user_to_org(organization_id, "manager@example.com", MANAGER_PASSWORD, Role.MANAGER)
    add_user_to_org(organization_id, "viewer@example.com", VIEWER_PASSWORD, Role.VIEWER)
    manager_client = new_client()
    manager_token = login(manager_client, "manager@example.com", MANAGER_PASSWORD)["access_token"]
    viewer_client = new_client()
    viewer_token = login(viewer_client, "viewer@example.com", VIEWER_PASSWORD)["access_token"]

    manager_csv = CSV_HEADER + "\r\nManager Import,MGR-001,,Electronics,,1,0,1.00,2.00,\r\n"
    manager_upload = _upload(manager_client, manager_token, manager_csv, dry_run=False)
    assert manager_upload.status_code == 200
    assert manager_upload.json()["created"] == 1

    viewer_upload = _upload(viewer_client, viewer_token, manager_csv, dry_run=False)
    assert viewer_upload.status_code == 403

    bad_extension = _upload(client, token, content, filename="products.txt")
    assert bad_extension.status_code == 400
    assert bad_extension.json()["error"]["code"] == "invalid_file_type"

    assert (
        _upload(client, token, content.replace(CSV_HEADER, "name,sku,description")).status_code
        == 400
    )


def test_csv_import_validation_errors_are_atomic(client):
    admin = setup_admin(client)
    token = admin["access_token"]
    headers = auth_headers(token)
    category = create_category(client, token, "Electronics")
    create_supplier(client, token, "Acme Supply")
    existing = create_product(
        client,
        token,
        category["id"],
        sku="EXIST-1",
        name="Existing",
        initial_quantity=1,
    )
    assert existing["id"]

    content = (
        CSV_HEADER
        + "\r\n"
        + "Good Row,GOOD-1,,Electronics,,2,0,1.00,2.00,\r\n"
        + "Bad Category,BAD-1,,Unknown,,1,0,1.00,2.00,\r\n"
        + "Bad Supplier,BAD-2,,Electronics,Missing Supplier,1,0,1.00,2.00,\r\n"
        + "Negative Qty,NEG-1,,Electronics,,-1,0,1.00,2.00,\r\n"
        + "Bad Price,PRICE-1,,Electronics,,1,0,abc,2.00,\r\n"
        + "Precision,PREC-1,,Electronics,,1,0,1.999,2.00,\r\n"
        + "Duplicate SKU,GOOD-1,,Electronics,,1,0,1.00,2.00,\r\n"
        + "Existing SKU,exist-1,,Electronics,,1,0,1.00,2.00,\r\n"
        + "Duplicate Barcode,BC-1,555555,Electronics,,1,0,1.00,2.00,\r\n"
        + "Second Barcode,BC-2,555555,Electronics,,1,0,1.00,2.00,\r\n"
    )

    dry_run = _upload(client, token, content)
    assert dry_run.status_code == 200, dry_run.text
    body = dry_run.json()
    assert body["total_rows"] == 10
    assert body["valid_rows"] == 2
    assert body["invalid_rows"] == 8
    assert body["created"] == 0
    assert [row["sku"] for row in body["preview"]] == ["GOOD-1", "BC-1"]

    errors_by_row: dict[int, list[dict]] = {}
    for error in body["errors"]:
        errors_by_row.setdefault(error["row"], []).append(error)
    assert set(errors_by_row) == {3, 4, 5, 6, 7, 8, 9, 11}
    assert errors_by_row[3][0]["field"] == "category"
    assert errors_by_row[3][0]["message"] == "Category not found"
    assert errors_by_row[4][0]["field"] == "supplier"
    assert errors_by_row[5][0]["field"] == "quantity"
    assert errors_by_row[6][0]["field"] == "cost_price"
    assert errors_by_row[7][0]["message"] == "Must have at most 2 decimal places"
    assert errors_by_row[8][0]["message"] == "Duplicate SKU in file"
    assert errors_by_row[9][0]["message"] == "SKU already exists"
    assert errors_by_row[11][0]["message"] == "Duplicate barcode in file"

    commit = _upload(client, token, content, dry_run=False)
    assert commit.status_code == 422
    error = commit.json()["error"]
    assert error["code"] == "import_validation_failed"
    assert error["details"]["total_rows"] == 10
    assert error["details"]["valid_rows"] == 2
    assert error["details"]["invalid_rows"] == 8
    assert len(error["details"]["errors"]) == 8

    products = client.get("/api/v1/products", headers=headers).json()
    assert products["total"] == 1
    assert products["items"][0]["sku"] == "EXIST-1"

    movements = client.get("/api/v1/stock-movements", headers=headers).json()
    assert movements["total"] == 1

    missing_header = _upload(client, token, "name,sku\r\nA,B\r\n")
    assert missing_header.status_code == 400
    assert missing_header.json()["error"]["code"] == "invalid_csv_header"
    assert missing_header.json()["error"]["details"]["missing"] == ["category"]

    unknown_header = _upload(
        client,
        token,
        "name,sku,category,unexpected\r\nA,B,Electronics,x\r\n",
    )
    assert unknown_header.status_code == 400
    assert unknown_header.json()["error"]["code"] == "invalid_csv_header"
    assert unknown_header.json()["error"]["details"]["unknown"] == ["unexpected"]

    empty = _upload(client, token, "")
    assert empty.status_code == 400
    assert empty.json()["error"]["code"] == "empty_csv"

    header_only = _upload(client, token, CSV_HEADER + "\r\n")
    assert header_only.status_code == 400
    assert header_only.json()["error"]["code"] == "empty_csv"

    too_many = (
        CSV_HEADER
        + "\r\n"
        + "".join(
            f"Bulk {index},BULK-{index},,Electronics,,1,0,1.00,2.00,\r\n" for index in range(1001)
        )
    )
    too_many_response = _upload(client, token, too_many)
    assert too_many_response.status_code == 400
    assert too_many_response.json()["error"]["code"] == "too_many_rows"
    assert too_many_response.json()["error"]["details"]["max_rows"] == 1000

    bom_content = (
        "\ufeff" + CSV_HEADER + "\r\nBOM Row,BOM-001,,Electronics,,1,0,1.00,2.00,\r\n"
    ).encode("utf-8")
    bom_upload = _upload(client, token, bom_content, dry_run=False)
    assert bom_upload.status_code == 200, bom_upload.text
    assert bom_upload.json()["created"] == 1
