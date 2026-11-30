import axios from 'axios';
import {
  AuditLog,
  AuthResponse,
  Category,
  DashboardReport,
  InventoryBalance,
  InventoryTransaction,
  LowStockItem,
  NormalizedReading,
  Product,
  ScaleDevice,
  ScaleStatusType,
  SessionPreview,
  StockReportItem,
  StorageLocation,
  User,
  Warehouse,
  WeighingSession,
  WeightProfile,
  Kit,
  KitCreate,
  KitWeightVerifyRequest,
  KitWeightVerifyResponse,
  KitIssueRequest,
  KitIssueResponse,
  PurchaseOrder,
  PurchaseOrderCreate,
  PurchaseOrderReceiveItemRequest,
  PurchaseOrderReceiveItemResponse,
} from '../types';

// Support production VITE_API_URL environment variable for Vercel deployment
const API_BASE_URL = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL.replace(/\/+$/, '')}/api/v1`
  : '/api/v1';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Attach JWT access token if present in localStorage
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('smartscale_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Authentication
export const authApi = {
  login: async (email: string, password: string): Promise<AuthResponse> => {
    const res = await api.post<AuthResponse>('/auth/login', { email, password });
    return res.data;
  },
  getMe: async (): Promise<User> => {
    const res = await api.get<User>('/auth/me');
    return res.data;
  },
  setupAdmin: async (): Promise<User> => {
    const res = await api.post<User>('/auth/setup-initial-admin');
    return res.data;
  },
};

// Products & Categories
export const productApi = {
  getProducts: async (params?: { search?: string; category_id?: number; is_active?: boolean }): Promise<Product[]> => {
    const res = await api.get<Product[]>('/products', { params });
    return res.data;
  },
  getProduct: async (id: number): Promise<Product> => {
    const res = await api.get<Product>(`/products/${id}`);
    return res.data;
  },
  createProduct: async (data: Partial<Product>): Promise<Product> => {
    const res = await api.post<Product>('/products', data);
    return res.data;
  },
  updateProduct: async (id: number, data: Partial<Product>): Promise<Product> => {
    const res = await api.put<Product>(`/products/${id}`, data);
    return res.data;
  },
  deactivateProduct: async (id: number): Promise<void> => {
    await api.delete(`/products/${id}`);
  },
  getCategories: async (): Promise<Category[]> => {
    const res = await api.get<Category[]>('/categories');
    return res.data;
  },
  createCategory: async (data: { name: string; description?: string }): Promise<Category> => {
    const res = await api.post<Category>('/categories', data);
    return res.data;
  },
  importCsv: async (file: File): Promise<{ imported_count: number; updated_count: number; skipped_count: number; errors: string[] }> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post('/products/import-csv', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },
  getImportTemplateUrl: () => '/api/v1/products/import-template.csv',
};

// Calibration
export const calibrationApi = {
  calculatePreview: async (data: { reference_quantity: number; reference_net_weight_g: number; scale_division_g?: number }) => {
    const res = await api.post('/calibration/calculate', data);
    return res.data;
  },
  getProfiles: async (productId: number): Promise<WeightProfile[]> => {
    const res = await api.get<WeightProfile[]>(`/products/${productId}/weight-profiles`);
    return res.data;
  },
  createProfile: async (productId: number, data: Partial<WeightProfile>): Promise<WeightProfile> => {
    const res = await api.post<WeightProfile>(`/products/${productId}/weight-profiles`, data);
    return res.data;
  },
  activateProfile: async (profileId: number): Promise<WeightProfile> => {
    const res = await api.post<WeightProfile>(`/weight-profiles/${profileId}/activate`);
    return res.data;
  },
};

// Scales
export const scaleApi = {
  getScales: async (): Promise<ScaleDevice[]> => {
    const res = await api.get<ScaleDevice[]>('/scales');
    return res.data;
  },
  connectScale: async (id: number, useMock: boolean = true, comPort?: string, baudRate?: number) => {
    const res = await api.post(`/scales/${id}/connect`, { use_mock: useMock, com_port: comPort, baud_rate: baudRate });
    return res.data;
  },
  disconnectScale: async (id: number) => {
    const res = await api.post(`/scales/${id}/disconnect`);
    return res.data;
  },
  tare: async (id: number, tareG?: number) => {
    const res = await api.post(`/scales/${id}/tare`, null, { params: { tare_g: tareG } });
    return res.data;
  },
  zero: async (id: number) => {
    const res = await api.post(`/scales/${id}/zero`);
    return res.data;
  },
  setMockWeight: async (id: number, weightG: number, stable: boolean = true, tareG?: number, overload?: boolean, disconnect?: boolean) => {
    const res = await api.post(`/scales/${id}/mock-weight`, {
      weight_g: weightG,
      stable,
      tare_g: tareG,
      simulate_overload: overload || false,
      simulate_disconnect: disconnect || false,
    });
    return res.data;
  },
  scanPorts: async (): Promise<Array<{ device: string; description: string; hwid: string; is_usb_serial: boolean }>> => {
    const res = await api.get('/scales/ports/scan');
    return res.data?.ports || [];
  },
  pushReading: async (id: number, reading: NormalizedReading) => {
    const res = await api.post(`/scales/${id}/push-reading`, reading);
    return res.data;
  },
};

// Weighing Sessions
export const weighingApi = {
  createSession: async (data: { product_id: number; transaction_type: string; storage_location_id: number; device_id?: number }): Promise<WeighingSession> => {
    const res = await api.post<WeighingSession>('/weighing/sessions', data);
    return res.data;
  },
  getSession: async (id: number): Promise<WeighingSession> => {
    const res = await api.get<WeighingSession>(`/weighing/sessions/${id}`);
    return res.data;
  },
  captureTare: async (sessionId: number, tareG?: number): Promise<WeighingSession> => {
    const res = await api.post<WeighingSession>(`/weighing/sessions/${sessionId}/capture-tare`, { tare_weight_g: tareG });
    return res.data;
  },
  getPreview: async (sessionId: number): Promise<SessionPreview> => {
    const res = await api.get<SessionPreview>(`/weighing/sessions/${sessionId}/preview`);
    return res.data;
  },
  confirmSession: async (sessionId: number, data: { idempotency_key: string; supplier_reference?: string; notes?: string }): Promise<InventoryTransaction> => {
    const res = await api.post<InventoryTransaction>(`/weighing/sessions/${sessionId}/confirm`, data);
    return res.data;
  },
  cancelSession: async (sessionId: number): Promise<WeighingSession> => {
    const res = await api.post<WeighingSession>(`/weighing/sessions/${sessionId}/cancel`);
    return res.data;
  },
};

// Inventory Operations
export const inventoryApi = {
  getBalances: async (params?: { product_id?: number; warehouse_id?: number; storage_location_id?: number }): Promise<InventoryBalance[]> => {
    const res = await api.get<InventoryBalance[]>('/inventory/balances', { params });
    return res.data;
  },
  receiveStock: async (data: any): Promise<InventoryTransaction> => {
    const res = await api.post<InventoryTransaction>('/inventory/receive', data);
    return res.data;
  },
  issueStock: async (data: any): Promise<InventoryTransaction> => {
    const res = await api.post<InventoryTransaction>('/inventory/issue', data);
    return res.data;
  },
  adjustStock: async (data: any): Promise<InventoryTransaction> => {
    const res = await api.post<InventoryTransaction>('/inventory/adjust', data);
    return res.data;
  },
  transferStock: async (data: any) => {
    const res = await api.post('/inventory/transfer', data);
    return res.data;
  },
  getTransactions: async (params?: { product_id?: number; transaction_type?: string }): Promise<InventoryTransaction[]> => {
    const res = await api.get<InventoryTransaction[]>('/inventory/transactions', { params });
    return res.data;
  },
};

// Warehouses & Locations
export const warehouseApi = {
  getWarehouses: async (): Promise<Warehouse[]> => {
    const res = await api.get<Warehouse[]>('/warehouses');
    return res.data;
  },
  createWarehouse: async (data: { name: string; address?: string }): Promise<Warehouse> => {
    const res = await api.post<Warehouse>('/warehouses', data);
    return res.data;
  },
  getLocations: async (warehouseId?: number): Promise<StorageLocation[]> => {
    const res = await api.get<StorageLocation[]>('/storage-locations', { params: { warehouse_id: warehouseId } });
    return res.data;
  },
  createLocation: async (data: Partial<StorageLocation>): Promise<StorageLocation> => {
    const res = await api.post<StorageLocation>('/storage-locations', data);
    return res.data;
  },
};

// Users & Administration
export const userApi = {
  getUsers: async (params?: { search?: string; role?: string; is_active?: boolean }): Promise<User[]> => {
    const res = await api.get<User[]>('/users', { params });
    return res.data;
  },
  getUser: async (id: number): Promise<User> => {
    const res = await api.get<User>(`/users/${id}`);
    return res.data;
  },
  createUser: async (data: { name: string; email: string; password: string; role: string; is_active?: boolean }): Promise<User> => {
    const res = await api.post<User>('/users', data);
    return res.data;
  },
  updateUser: async (id: number, data: Partial<User> & { password?: string }): Promise<User> => {
    const res = await api.put<User>(`/users/${id}`, data);
    return res.data;
  },
  deactivateUser: async (id: number): Promise<User> => {
    const res = await api.delete<User>(`/users/${id}`);
    return res.data;
  },
};

// Reports
export const reportApi = {
  getDashboard: async (): Promise<DashboardReport> => {
    const res = await api.get<DashboardReport>('/reports/dashboard');
    return res.data;
  },
  getLowStock: async (): Promise<LowStockItem[]> => {
    const res = await api.get<LowStockItem[]>('/reports/low-stock');
    return res.data;
  },
  getStockReport: async (): Promise<StockReportItem[]> => {
    const res = await api.get<StockReportItem[]>('/reports/stock');
    return res.data;
  },
  getConsumption: async (days: number = 30) => {
    const res = await api.get('/reports/product-consumption', { params: { days } });
    return res.data;
  },
  getExportStockUrl: () => '/api/v1/reports/export/stock.csv',
};

// Audit Logs
export const auditApi = {
  getLogs: async (params?: { action?: string; entity_type?: string; user_id?: number }): Promise<AuditLog[]> => {
    const res = await api.get<AuditLog[]>('/audit-logs', { params });
    return res.data;
  },
};

// Assembly Kits & BOM
export const kitApi = {
  getKits: async (params?: { search?: string; is_active?: boolean }): Promise<Kit[]> => {
    const res = await api.get<Kit[]>('/kits', { params });
    return res.data;
  },
  getKit: async (id: number): Promise<Kit> => {
    const res = await api.get<Kit>(`/kits/${id}`);
    return res.data;
  },
  createKit: async (data: KitCreate): Promise<Kit> => {
    const res = await api.post<Kit>('/kits', data);
    return res.data;
  },
  verifyKitWeight: async (kitId: number, data: KitWeightVerifyRequest): Promise<KitWeightVerifyResponse> => {
    const res = await api.post<KitWeightVerifyResponse>(`/kits/${kitId}/weigh-verify`, data);
    return res.data;
  },
  issueKit: async (kitId: number, data: KitIssueRequest): Promise<KitIssueResponse> => {
    const res = await api.post<KitIssueResponse>(`/kits/${kitId}/issue`, data);
    return res.data;
  },
};

// Purchase Orders & Receiving
export const purchaseOrderApi = {
  getPurchaseOrders: async (params?: { status?: string; search?: string }): Promise<PurchaseOrder[]> => {
    const res = await api.get<PurchaseOrder[]>('/purchase-orders', { params });
    return res.data;
  },
  getPurchaseOrder: async (id: number): Promise<PurchaseOrder> => {
    const res = await api.get<PurchaseOrder>(`/purchase-orders/${id}`);
    return res.data;
  },
  createPurchaseOrder: async (data: PurchaseOrderCreate): Promise<PurchaseOrder> => {
    const res = await api.post<PurchaseOrder>('/purchase-orders', data);
    return res.data;
  },
  receiveItem: async (
    poId: number,
    itemId: number,
    data: PurchaseOrderReceiveItemRequest
  ): Promise<PurchaseOrderReceiveItemResponse> => {
    const res = await api.post<PurchaseOrderReceiveItemResponse>(`/purchase-orders/${poId}/items/${itemId}/receive`, data);
    return res.data;
  },
};

export { api };
export default api;
