# StockFlow Database Design

## 1. Relationship overview

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ MEMBERSHIPS : has
  USERS ||--o{ MEMBERSHIPS : joins
  ORGANIZATIONS ||--o{ CATEGORIES : owns
  ORGANIZATIONS ||--o{ SUPPLIERS : owns
  ORGANIZATIONS ||--o{ PRODUCTS : owns
  CATEGORIES ||--o{ PRODUCTS : contains
  SUPPLIERS ||--o{ PRODUCTS : supplies
  PRODUCTS ||--o{ STOCK_MOVEMENTS : records
  USERS ||--o{ STOCK_MOVEMENTS : performs
  SUPPLIERS ||--o{ STOCK_MOVEMENTS : source
  ORGANIZATIONS ||--o{ INVITATIONS : issues
  USERS ||--o{ REFRESH_SESSIONS : has
```

## 2. Tables

### organizations

| Column | Type | Rules |
|---|---|---|
| id | UUID | PK |
| name | varchar(120) | not null |
| currency | char(3) | ISO 4217, default `USD` |
| timezone | varchar(64) | IANA name, default `UTC` |
| created_at / updated_at | timestamptz | not null, UTC |

Only one organization is created through the public setup flow. The database allows multiple organizations so isolation tests and future multi-tenant support remain possible.

### users

| Column | Type | Rules |
|---|---|---|
| id | UUID | PK |
| email | varchar(254) | not null, normalized lowercase, unique |
| password_hash | varchar(255) | not null |
| full_name | varchar(120) | not null |
| is_active | boolean | not null, default true |
| last_login_at | timestamptz | nullable |
| created_at / updated_at | timestamptz | not null |

### memberships

| Column | Type | Rules |
|---|---|---|
| id | UUID | PK |
| organization_id | UUID | FK organizations, cascade |
| user_id | UUID | FK users, cascade |
| role | varchar(16) | `admin`, `manager`, `viewer` |
| created_at / updated_at | timestamptz | not null |

Constraints: `unique(organization_id, user_id)`, `unique(user_id)` for v1, role CHECK.

### invitations

| Column | Type | Rules |
|---|---|---|
| id | UUID | PK |
| organization_id | UUID | FK organizations, cascade |
| email | varchar(254) | normalized lowercase |
| role | varchar(16) | admin/manager/viewer |
| token_hash | char(64) | unique, SHA-256 |
| expires_at | timestamptz | not null |
| accepted_at | timestamptz | nullable |
| created_by_id | UUID | FK users, set null |
| created_at | timestamptz | not null |

Partial unique index: one pending invitation per `(organization_id, lower(email))` where `accepted_at IS NULL`.

### refresh_sessions

| Column | Type | Rules |
|---|---|---|
| id | UUID | PK |
| user_id | UUID | FK users, cascade |
| token_hash | char(64) | unique |
| expires_at | timestamptz | not null |
| revoked_at | timestamptz | nullable |
| replaced_by_id | UUID | self-FK, set null |
| user_agent | varchar(255) | nullable |
| ip_address | varchar(45) | nullable |
| last_used_at | timestamptz | nullable; updated on refresh |
| created_at | timestamptz | not null |

### categories

| Column | Type | Rules |
|---|---|---|
| id | UUID | PK |
| organization_id | UUID | FK organizations, cascade |
| name | varchar(80) | not null |
| color | varchar(7) | `#RRGGBB` |
| created_at / updated_at | timestamptz | not null |

Unique functional index on `(organization_id, lower(name))`.

### suppliers

| Column | Type | Rules |
|---|---|---|
| id | UUID | PK |
| organization_id | UUID | FK organizations, cascade |
| company_name | varchar(120) | not null |
| contact_person | varchar(120) | nullable |
| email | varchar(254) | nullable, validated |
| phone | varchar(40) | nullable |
| address | text | nullable |
| notes | text | nullable |
| created_at / updated_at | timestamptz | not null |

Unique functional index on `(organization_id, lower(company_name))`.

### products

| Column | Type | Rules |
|---|---|---|
| id | UUID | PK |
| organization_id | UUID | FK organizations, cascade |
| name | varchar(200) | not null |
| sku | varchar(64) | not null |
| barcode | varchar(64) | nullable; unique when present |
| description | text | nullable |
| category_id | UUID | FK categories, restrict |
| supplier_id | UUID | FK suppliers, restrict, nullable |
| quantity | integer | not null, default 0, `>= 0` |
| min_stock | integer | not null, default 0, `>= 0` |
| cost_price | numeric(12,2) | not null, default 0, `>= 0` |
| selling_price | numeric(12,2) | not null, default 0, `>= 0` |
| archived_at | timestamptz | nullable |
| created_at / updated_at | timestamptz | not null |

Constraints/indexes:
- Unique functional index `(organization_id, lower(sku))` across active and archived products.
- Partial unique index `(organization_id, barcode)` where barcode is not null.
- Indexes: `(organization_id, archived_at)`, `(organization_id, category_id)`, `(organization_id, supplier_id)`.
- Optional trigram indexes on name/SKU for search.

### stock_movements

| Column | Type | Rules |
|---|---|---|
| id | UUID | PK |
| organization_id | UUID | FK organizations, cascade |
| product_id | UUID | FK products, restrict |
| movement_type | varchar(16) | `in`, `out`, `adjustment` |
| quantity | integer | `> 0` (absolute magnitude) |
| previous_quantity | integer | `>= 0` |
| new_quantity | integer | `>= 0` |
| reason | varchar(160) | not null, non-empty |
| notes | text | nullable |
| supplier_id | UUID | FK suppliers, restrict, nullable; only for `in` |
| created_by_id | UUID | FK users, restrict |
| created_at | timestamptz | not null, default now() |

Type consistency CHECK:

```sql
(movement_type = 'in'
  AND new_quantity = previous_quantity + quantity)
OR (movement_type = 'out'
  AND new_quantity = previous_quantity - quantity)
OR (movement_type = 'adjustment'
  AND new_quantity <> previous_quantity
  AND abs(new_quantity - previous_quantity) = quantity)
```

Additional CHECK: `(movement_type = 'in' OR supplier_id IS NULL)`.

Indexes:
- `(organization_id, created_at DESC)`
- `(product_id, created_at DESC)`
- `(organization_id, movement_type, created_at DESC)`
- `(organization_id, supplier_id, created_at DESC)`

Immutability:
- No API updates/deletes.
- PostgreSQL trigger `prevent_stock_movement_mutation` raises on UPDATE or DELETE.

## 3. Status calculation

```text
out_of_stock : quantity = 0
low_stock    : quantity > 0 AND quantity <= min_stock
in_stock     : quantity > 0 AND quantity > min_stock
```

Low Stock KPI counts only `low_stock`; Out of Stock is separate. The Alerts page can show both.

## 4. Deletion and retention policy

| Entity | Policy |
|---|---|
| Organization | No delete endpoint in v1 |
| User | Deactivate only; last active Admin cannot be deactivated/demoted |
| Membership | Not deleted through the API; role changes and deactivation only |
| Product | Archive via `archived_at`; blocked while quantity > 0 |
| Category | Hard delete only when no products reference it (including archived) |
| Supplier | Hard delete only when no products and no stock movements reference it |
| StockMovement | Immutable; no update/delete |
| Invitation | Can be revoked/deleted by Admin |
| RefreshSession | Revoked on logout/password change/deactivation |

## 5. Transaction and concurrency rules

- Every write operation uses a single SQLAlchemy session and explicit commit.
- Stock operations lock the product row with `SELECT ... FOR UPDATE` before calculating the new balance.
- The product balance update and movement insert happen in the same transaction.
- If the computed balance is negative, the transaction is rolled back and the API returns `409` with available quantity.
- Database CHECK constraints are a second line of defense.
- Tests include concurrent stock-out attempts to verify that only one can consume the remaining balance.

## 6. Reporting definitions

- **Total inventory value** = sum of `quantity * cost_price` for active products.
- **Low stock count** = active products with `0 < quantity <= min_stock`.
- **Out of stock count** = active products with `quantity = 0`.
- **Inventory by category** = active product count, total quantity, and value at cost per category.
- **Stock in/out report** = movement sums by date range, category, product, and type.
- **Inventory changes over time** = daily in/out/adjustment units and net change. Historical value is not reconstructed with current prices; only current inventory value is reported.
- **Most stocked products** = active products ordered by quantity descending.
- **Lowest stock products** = active products ordered by quantity ascending, with status.
- **Movement history** = immutable rows with product, type, quantity, previous/new balance, user, and timestamp.

## 7. Time and money

- All timestamps are stored in UTC (`timestamptz`).
- Organization timezone is used for date-range boundaries and display in reports.
- Money uses PostgreSQL `numeric(12,2)` and Python `Decimal`; never float.
- API decimal fields are serialized as strings. The frontend formats them with `Intl.NumberFormat` using the organization currency.
