import api from '../services/api';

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

export const listKits = async (search?: string, isActive?: boolean): Promise<Kit[]> => {
  const params: Record<string, any> = {};
  if (search) params.search = search;
  if (isActive !== undefined) params.is_active = isActive;
  const res = await api.get<Kit[]>('/kits', { params });
  return res.data;
};

export const getKit = async (id: number): Promise<Kit> => {
  const res = await api.get<Kit>(`/kits/${id}`);
  return res.data;
};

export const createKit = async (data: KitCreate): Promise<Kit> => {
  const res = await api.post<Kit>('/kits', data);
  return res.data;
};

export const updateKit = async (id: number, data: Partial<KitCreate>): Promise<Kit> => {
  const res = await api.put<Kit>(`/kits/${id}`, data);
  return res.data;
};

export const verifyKitWeight = async (
  kitId: number,
  data: KitWeightVerifyRequest
): Promise<KitWeightVerifyResponse> => {
  const res = await api.post<KitWeightVerifyResponse>(`/kits/${kitId}/weigh-verify`, data);
  return res.data;
};

export const issueKit = async (
  kitId: number,
  data: KitIssueRequest
): Promise<KitIssueResponse> => {
  const res = await api.post<KitIssueResponse>(`/kits/${kitId}/issue`, data);
  return res.data;
};
