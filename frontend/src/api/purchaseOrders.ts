import api from '../services/api';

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

export const listPurchaseOrders = async (
  status?: string,
  search?: string
): Promise<PurchaseOrder[]> => {
  const params: Record<string, any> = {};
  if (status && status !== 'ALL') params.status = status;
  if (search) params.search = search;
  const res = await api.get<PurchaseOrder[]>('/purchase-orders', { params });
  return res.data;
};

export const getPurchaseOrder = async (id: number): Promise<PurchaseOrder> => {
  const res = await api.get<PurchaseOrder>(`/purchase-orders/${id}`);
  return res.data;
};

export const createPurchaseOrder = async (
  data: PurchaseOrderCreate
): Promise<PurchaseOrder> => {
  const res = await api.post<PurchaseOrder>('/purchase-orders', data);
  return res.data;
};

export const receivePoItem = async (
  poId: number,
  itemId: number,
  data: PurchaseOrderReceiveItemRequest
): Promise<PurchaseOrderReceiveItemResponse> => {
  const res = await api.post<PurchaseOrderReceiveItemResponse>(
    `/purchase-orders/${poId}/items/${itemId}/receive`,
    data
  );
  return res.data;
};
