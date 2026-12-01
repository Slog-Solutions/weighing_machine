export type UserRole = 'ADMINISTRATOR' | 'INVENTORY_MANAGER' | 'OPERATOR';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface Category {
  id: number;
  name: string;
  description?: string;
  created_at: string;
}

export interface WeightProfile {
  id: number;
  product_id: number;
  profile_name: string;
  average_piece_weight_g: number;
  reference_quantity: number;
  reference_net_weight_g: number;
  lot_number?: string;
  sample_count: number;
  is_active: boolean;
  created_by?: number;
  created_at: string;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  description?: string;
  category_id?: number;
  unit: string;
  minimum_stock: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  category?: Category;
  active_weight_profile?: WeightProfile;
  total_stock_on_hand: number;
}

export type ScaleStatusType = 'CONNECTED' | 'DISCONNECTED' | 'CONNECTING' | 'ERROR' | 'OVERLOAD' | 'UNDERLOAD';

export interface NormalizedReading {
  device_id: number;
  weight_g: number;
  gross_weight_g: number;
  tare_weight_g: number;
  net_weight_g: number;
  unit: string;
  stable: boolean;
  status: ScaleStatusType;
  received_at: string;
  reading_id: string;
  raw_message?: string;
  is_stale: boolean;
}

export interface ScaleDevice {
  id: number;
  device_name: string;
  manufacturer: string;
  model: string;
  connection_type: string;
  com_port: string;
  baud_rate: number;
  data_bits: number;
  parity: string;
  stop_bits: number;
  flow_control: string;
  capacity_g: number;
  minimum_load_g: number;
  division_g: number;
  stability_tolerance_g: number;
  stability_duration_ms: number;
  is_active: boolean;
  created_at: string;
}

export interface Warehouse {
  id: number;
  name: string;
  address?: string;
  is_active: boolean;
  created_at: string;
  locations?: StorageLocation[];
}

export interface StorageLocation {
  id: number;
  warehouse_id: number;
  parent_location_id?: number;
  location_code: string;
  location_type: string;
  description?: string;
  is_active: boolean;
  created_at: string;
  warehouse?: Warehouse;
}

export type WeighingSessionStatus = 'CREATED' | 'WAITING_FOR_WEIGHT' | 'READY' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';

export interface WeighingSession {
  id: number;
  session_number: string;
  product_id: number;
  weight_profile_id?: number;
  device_id?: number;
  transaction_type: 'INWARD' | 'OUTWARD' | 'ADJUSTMENT' | 'VERIFICATION';
  storage_location_id?: number;
  tare_weight_g: number;
  gross_weight_g: number;
  net_weight_g: number;
  estimated_quantity: number;
  stable: boolean;
  status: WeighingSessionStatus;
  operator_id: number;
  created_at: string;
  confirmed_at?: string;
}

export interface SessionPreview {
  session_id: number;
  session_number: string;
  product_id: number;
  product_name: string;
  sku: string;
  apw_g: number;
  gross_weight_g: number;
  tare_weight_g: number;
  net_weight_g: number;
  raw_estimated_quantity: number;
  estimated_quantity: number;
  stable: boolean;
  status: string;
  transaction_type: string;
  current_location_stock: number;
  projected_location_stock: number;
  quality_warning?: string;
  is_confirmable: boolean;
}

export interface InventoryBalance {
  id: number;
  product_id: number;
  product_name: string;
  product_sku: string;
  storage_location_id: number;
  location_code: string;
  warehouse_name: string;
  quantity_on_hand: number;
  total_product_stock?: number;
  minimum_stock: number;
  apw_g?: number;
  updated_at: string;
}

export interface InventoryTransaction {
  id: number;
  transaction_number: string;
  product_id: number;
  product_name?: string;
  product_sku?: string;
  storage_location_id: number;
  location_code?: string;
  transaction_type: string;
  quantity_delta: number;
  gross_weight_g?: number;
  tare_weight_g?: number;
  net_weight_g?: number;
  average_piece_weight_g?: number;
  supplier_reference?: string;
  notes?: string;
  idempotency_key: string;
  created_by: number;
  creator_name?: string;
  created_at: string;
}

export interface DashboardReport {
  total_products: number;
  total_categories: number;
  total_stock_pieces: number;
  low_stock_count: number;
  out_of_stock_count: number;
  today_inward_pieces: number;
  today_outward_pieces: number;
  scale_connected: boolean;
  scale_device_name: string;
  scale_status: string;
}

export interface LowStockItem {
  product_id: number;
  sku: string;
  name: string;
  category_name?: string;
  total_stock: number;
  minimum_stock: number;
  deficit: number;
}

export interface StockReportItem {
  product_id: number;
  sku: string;
  name: string;
  category_name?: string;
  unit: string;
  total_stock: number;
  minimum_stock: number;
  apw_g?: number;
  estimated_total_weight_kg?: number;
  status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
}

export interface ConsumptionReportItem {
  product_id: number;
  sku: string;
  name: string;
  total_issued_pieces: number;
  total_received_pieces: number;
  transaction_count: number;
}

export interface AuditLog {
  id: number;
  user_id?: number;
  action: string;
  entity_type: string;
  entity_id: string;
  old_values?: string;
  new_values?: string;
  created_at: string;
  user?: User;
}

// Assembly Kits & BOM
export interface KitItem {
  id: number;
  product_id: number;
  product_sku?: string;
  product_name?: string;
  apw_g?: number;
  quantity: number;
  item_theoretical_weight_g?: number;
}

export interface Kit {
  id: number;
  sku: string;
  name: string;
  description?: string;
  packaging_tare_g: number;
  tolerance_percentage: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  items: KitItem[];
  theoretical_unit_weight_g: number;
  has_calibrated_items: boolean;
}

export interface KitCreateItem {
  product_id: number;
  quantity: number;
}

export interface KitCreate {
  sku: string;
  name: string;
  description?: string;
  packaging_tare_g?: number;
  tolerance_percentage?: number;
  is_active?: boolean;
  items: KitCreateItem[];
}

export interface KitWeightVerifyRequest {
  measured_gross_g: number;
  packaging_tare_g?: number;
  kits_count: number;
}

export interface KitWeightVerifyResponse {
  kit_id: number;
  kit_sku: string;
  kit_name: string;
  kits_count: number;
  packaging_tare_g: number;
  measured_gross_g: number;
  measured_net_g: number;
  theoretical_unit_weight_g: number;
  expected_total_net_g: number;
  weight_delta_g: number;
  error_percentage: number;
  tolerance_percentage: number;
  is_verified: boolean;
  status: 'PASSED' | 'UNDERWEIGHT' | 'OVERWEIGHT';
  diagnostic_message: string;
  suspected_part?: string;
}

export interface KitIssueRequest {
  kits_count: number;
  idempotency_key: string;
  storage_location_id?: number;
  notes?: string;
}

export interface KitIssueResponse {
  success: boolean;
  kit_id: number;
  kits_count: number;
  transactions_created: number;
  message: string;
  transaction_ids: number[];
}

// Purchase Orders & Receiving
export interface PurchaseOrderItem {
  id: number;
  po_id: number;
  product_id: number;
  product_sku?: string;
  product_name?: string;
  expected_quantity: number;
  received_quantity: number;
  remaining_quantity: number;
  unit_price?: number;
}

export interface PurchaseOrder {
  id: number;
  po_number: string;
  vendor_name: string;
  status: 'OPEN' | 'PARTIALLY_RECEIVED' | 'COMPLETED' | 'CANCELLED';
  notes?: string;
  created_by?: number;
  created_at: string;
  updated_at: string;
  items: PurchaseOrderItem[];
  total_expected_units: number;
  total_received_units: number;
  completion_percentage: number;
}

export interface PurchaseOrderItemCreate {
  product_id: number;
  expected_quantity: number;
  unit_price?: number;
}

export interface PurchaseOrderCreate {
  po_number: string;
  vendor_name: string;
  notes?: string;
  items: PurchaseOrderItemCreate[];
}

export interface PurchaseOrderReceiveItemRequest {
  storage_location_id: number;
  received_quantity: number;
  gross_weight_g?: number;
  tare_weight_g?: number;
  net_weight_g?: number;
  idempotency_key: string;
  notes?: string;
}

export interface PurchaseOrderReceiveItemResponse {
  success: boolean;
  po_id: number;
  po_number: string;
  po_status: string;
  item_id: number;
  product_id: number;
  received_delta: number;
  total_received: number;
  remaining_quantity: number;
  inventory_transaction_id: number;
  message: string;
}
