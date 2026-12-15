export type Role = "admin" | "manager" | "viewer";
export type ProductStatus = "in_stock" | "low_stock" | "out_of_stock";
export type MovementType = "in" | "out" | "adjustment";

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface ApiFieldError {
  field: string;
  message: string;
  type?: string;
}

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: unknown;
    request_id?: string | null;
  };
}

export interface SetupStatus {
  requires_setup: boolean;
}

export interface CurrentUser {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  organization_id: string;
  organization_name: string;
  currency: string;
  timezone: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: CurrentUser;
}

export interface SetupPayload {
  organization_name: string;
  currency: string;
  timezone: string;
  full_name: string;
  email: string;
  password: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
}

export interface AcceptInvitationPayload {
  token: string;
  full_name: string;
  password: string;
}

export interface UserSummary {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface UserUpdatePayload {
  full_name?: string;
  role?: Role;
  is_active?: boolean;
}

export interface Invitation {
  id: string;
  email: string;
  role: Role;
  expires_at: string;
  created_at: string;
  accept_url: string | null;
}

export interface InvitationCreatePayload {
  email: string;
  role: Role;
}

export interface Organization {
  id: string;
  name: string;
  currency: string;
  timezone: string;
  created_at: string;
}

export interface OrganizationUpdatePayload {
  name?: string;
  currency?: string;
  timezone?: string;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  product_count: number;
  total_stock_value: string;
  created_at: string;
  updated_at: string;
}

export interface CategoryCreatePayload {
  name: string;
  color: string;
}

export interface CategoryUpdatePayload {
  name?: string;
  color?: string;
}

export interface Supplier {
  id: string;
  company_name: string;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  product_count: number;
  created_at: string;
  updated_at: string;
}

export interface SupplierDetail extends Supplier {
  stock_in_count: number;
  total_stock_value: string;
}

export interface SupplierCreatePayload {
  company_name: string;
  contact_person?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  notes?: string | null;
}

export type SupplierUpdatePayload = Partial<SupplierCreatePayload>;

export interface CategoryRef {
  id: string;
  name: string;
  color: string;
}

export interface SupplierRef {
  id: string;
  company_name: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode: string | null;
  description: string | null;
  category: CategoryRef;
  supplier: SupplierRef | null;
  quantity: number;
  min_stock: number;
  cost_price: string;
  selling_price: string;
  total_value: string;
  status: ProductStatus;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductCreatePayload {
  name: string;
  sku: string;
  barcode?: string | null;
  description?: string | null;
  category_id: string;
  supplier_id?: string | null;
  initial_quantity?: number;
  min_stock?: number;
  cost_price?: string;
  selling_price?: string;
}

export interface ProductUpdatePayload {
  name?: string;
  sku?: string;
  barcode?: string | null;
  description?: string | null;
  category_id?: string;
  supplier_id?: string | null;
  min_stock?: number;
  cost_price?: string;
  selling_price?: string;
}

export interface ProductArchiveResponse {
  archived: boolean;
  archived_at: string;
}

export interface CsvImportError {
  row: number;
  field: string;
  message: string;
}

export interface CsvImportPreviewRow {
  row: number;
  name: string;
  sku: string;
  barcode: string | null;
  category: string;
  supplier: string | null;
  quantity: number;
  min_stock: number;
  cost_price: string;
  selling_price: string;
  description: string | null;
}

export interface CsvImportResult {
  dry_run: boolean;
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  created: number;
  errors: CsvImportError[];
  preview: CsvImportPreviewRow[];
}

export interface StockMovementProductRef {
  id: string;
  name: string;
  sku: string;
}

export interface StockMovementUserRef {
  id: string;
  full_name: string;
}

export interface StockMovement {
  id: string;
  product: StockMovementProductRef;
  movement_type: MovementType;
  quantity: number;
  previous_quantity: number;
  new_quantity: number;
  reason: string;
  notes: string | null;
  supplier: SupplierRef | null;
  created_by: StockMovementUserRef;
  created_at: string;
}

export interface StockInPayload {
  movement_type: "in";
  product_id: string;
  quantity: number;
  reason: string;
  notes?: string | null;
}

export interface StockOutPayload {
  movement_type: "out";
  product_id: string;
  quantity: number;
  reason: string;
  notes?: string | null;
}

export interface AdjustmentPayload {
  movement_type: "adjustment";
  product_id: string;
  new_quantity: number;
  reason: string;
  notes?: string | null;
}

export type StockMovementCreatePayload = StockInPayload | StockOutPayload | AdjustmentPayload;

export interface AlertSummary {
  low_stock: number;
  out_of_stock: number;
  total: number;
}

export interface MovementOverviewPoint {
  date: string;
  in_count: number;
  out_count: number;
  adjustment_count: number;
}

export interface StockInOutPoint {
  date: string;
  in_quantity: number;
  out_quantity: number;
}

export interface CategoryInventoryPoint {
  category_id: string;
  category_name: string;
  color: string;
  product_count: number;
  stock_value: string;
}

export interface DashboardKpis {
  total_products: number;
  total_stock_value: string;
  low_stock_items: number;
  out_of_stock: number;
  total_categories: number;
}

export interface DashboardCharts {
  movement_overview: MovementOverviewPoint[];
  stock_in_vs_out: StockInOutPoint[];
  inventory_value_by_category: CategoryInventoryPoint[];
  products_by_category: CategoryInventoryPoint[];
}

export interface DashboardResponse {
  kpis: DashboardKpis;
  charts: DashboardCharts;
  recent_transactions: StockMovement[];
  low_stock_products: Product[];
  recently_added_products: Product[];
}
