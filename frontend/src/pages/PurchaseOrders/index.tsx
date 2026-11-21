import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Truck,
  Plus,
  Scale,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Trash2,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  listPurchaseOrders,
  createPurchaseOrder,
  receivePoItem,
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseOrderCreate,
} from '../../api/purchaseOrders';
import { productApi, warehouseApi, scaleApi } from '../../services/api';
import { Product, Warehouse, ScaleDevice } from '../../types';
import { useScaleStream } from '../../hooks/useScaleStream';
import { soundEffects } from '../../utils/soundEffects';

export const PurchaseOrdersPage: React.FC = () => {
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [expandedPoId, setExpandedPoId] = useState<number | null>(null);

  // Queries
  const { data: purchaseOrders = [], isLoading } = useQuery<PurchaseOrder[]>({
    queryKey: ['purchase-orders', statusFilter, searchTerm],
    queryFn: () => listPurchaseOrders(statusFilter, searchTerm),
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ['products'],
    queryFn: () => productApi.getProducts(),
  });

  const { data: warehouses = [] } = useQuery<Warehouse[]>({
    queryKey: ['warehouses'],
    queryFn: () => warehouseApi.getWarehouses(),
  });

  const { data: scales = [] } = useQuery<ScaleDevice[]>({
    queryKey: ['scales'],
    queryFn: () => scaleApi.getScales(),
  });

  const activeScale = scales.find((s: ScaleDevice) => s.is_active) || scales[0];
  const { reading: liveReading, connected: isScaleConnected } = useScaleStream(activeScale?.id ?? 1);

  // Storage bins
  const allBins = warehouses.flatMap((w: Warehouse) =>
    (w.locations || []).map((loc: any) => ({
      id: loc.id,
      code: loc.location_code,
      warehouseName: w.name,
    }))
  );

  // Create PO Modal State
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [newPoNumber, setNewPoNumber] = useState<string>('');
  const [newVendor, setNewVendor] = useState<string>('');
  const [newNotes, setNewNotes] = useState<string>('');
  const [newItems, setNewItems] = useState<{ productId: number; expectedQuantity: number; unitPrice: number }[]>([
    { productId: 0, expectedQuantity: 1000, unitPrice: 0.1 },
  ]);

  // Receive Item Scale Modal State
  const [receivingItem, setReceivingItem] = useState<{ po: PurchaseOrder; item: PurchaseOrderItem } | null>(null);
  const [receiveBinId, setReceiveBinId] = useState<number>(0);
  const [receiveTare, setReceiveTare] = useState<number>(0);
  const [manualWeight, setManualWeight] = useState<number | null>(null);
  const [receiveQtyInput, setReceiveQtyInput] = useState<number>(0);
  const [receiveNotes, setReceiveNotes] = useState<string>('');
  const [receiptSuccessMsg, setReceiptSuccessMsg] = useState<string | null>(null);

  // Current weight for receiving
  const currentGross = manualWeight !== null ? manualWeight : (liveReading?.weight_g ?? 0);
  const currentNet = Math.max(0, currentGross - receiveTare);

  // Active product APW for the item being received
  const targetProduct = products.find((p: Product) => p.id === receivingItem?.item.product_id);
  const targetApw = targetProduct?.active_weight_profile?.average_piece_weight_g ?? 0;
  const calculatedCountFromScale = targetApw > 0 ? Math.round(currentNet / targetApw) : 0;

  // Create PO Mutation
  const createMutation = useMutation({
    mutationFn: async (payload: PurchaseOrderCreate) => {
      return await createPurchaseOrder(payload);
    },
    onSuccess: () => {
      soundEffects.success();
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      setShowCreateModal(false);
      setNewPoNumber('');
      setNewVendor('');
      setNewNotes('');
      setNewItems([{ productId: 0, expectedQuantity: 1000, unitPrice: 0.1 }]);
    },
    onError: (err: any) => {
      soundEffects.alert();
      alert(`Create PO Failed: ${err.response?.data?.detail || err.message}`);
    },
  });

  // Receive Item Mutation
  const receiveMutation = useMutation({
    mutationFn: async () => {
      if (!receivingItem) return;
      const idempotencyKey = `PO-REC-${receivingItem.po.id}-${receivingItem.item.id}-${Date.now()}`;
      return await receivePoItem(receivingItem.po.id, receivingItem.item.id, {
        storage_location_id: receiveBinId,
        received_quantity: receiveQtyInput,
        gross_weight_g: currentGross,
        tare_weight_g: receiveTare,
        net_weight_g: currentNet,
        notes: receiveNotes || `Scale weighed receipt for ${receivingItem.po.po_number}`,
        idempotency_key: idempotencyKey,
      });
    },
    onSuccess: (data) => {
      if (data) {
        soundEffects.success();
        setReceiptSuccessMsg(data.message);
        queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
        queryClient.invalidateQueries({ queryKey: ['inventory'] });
        queryClient.invalidateQueries({ queryKey: ['transactions'] });
        setReceivingItem(null);
        setTimeout(() => setReceiptSuccessMsg(null), 5000);
      }
    },
    onError: (err: any) => {
      soundEffects.alert();
      alert(`Receipt Failed: ${err.response?.data?.detail || err.message}`);
    },
  });

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-3">
            <Truck className="w-7 h-7 text-blue-500" />
            Purchase Orders & Goods Inward Note (GRN)
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Receive vendor shipments directly on the digital weighing machine and match counts to purchase order lines.
          </p>
        </div>

        <button
          onClick={() => {
            const autoPoNum = `PO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
            setNewPoNumber(autoPoNum);
            setShowCreateModal(true);
          }}
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white px-4 py-2.5 rounded-xl text-xs font-semibold uppercase tracking-wider shadow-md shadow-blue-500/20 active:scale-95 transition-all"
        >
          <Plus className="w-4 h-4" />
          Create Purchase Order
        </button>
      </div>

      {/* Success Alert */}
      {receiptSuccessMsg && (
        <div className="bg-emerald-950/80 border border-emerald-500/50 p-4 rounded-xl flex items-center gap-3 text-emerald-200 animate-fade-in shadow-lg">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span className="text-sm font-medium">{receiptSuccessMsg}</span>
        </div>
      )}

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row gap-4 items-center justify-between">
        <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 p-1 rounded-xl">
          {['ALL', 'OPEN', 'PARTIALLY_RECEIVED', 'COMPLETED'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold tracking-wider transition-all ${
                statusFilter === st
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search PO # or Vendor..."
            className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      {/* Purchase Orders List */}
      <div className="space-y-4">
        {purchaseOrders.map((po) => {
          const isExpanded = expandedPoId === po.id;
          return (
            <div
              key={po.id}
              className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl transition-all"
            >
              {/* Header row */}
              <div
                onClick={() => setExpandedPoId(isExpanded ? null : po.id)}
                className="p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 cursor-pointer hover:bg-slate-800/40 select-none"
              >
                <div className="flex items-center gap-3">
                  <div className="text-slate-400">
                    {isExpanded ? <ChevronDown className="w-5 h-5 text-blue-400" /> : <ChevronRight className="w-5 h-5" />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-bold text-base text-white">{po.po_number}</span>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold border ${
                          po.status === 'COMPLETED'
                            ? 'bg-emerald-950 text-emerald-400 border-emerald-800/50'
                            : po.status === 'PARTIALLY_RECEIVED'
                            ? 'bg-blue-950 text-blue-400 border-blue-800/50'
                            : 'bg-amber-950 text-amber-400 border-amber-800/50'
                        }`}
                      >
                        {po.status}
                      </span>
                    </div>
                    <span className="text-xs text-slate-400 block mt-0.5">
                      Vendor: <span className="text-slate-200 font-medium">{po.vendor_name}</span> • Created:{' '}
                      {new Date(po.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full md:w-64 space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Progress</span>
                    <span className="text-blue-400 font-bold">
                      {po.total_received_units} / {po.total_expected_units} ({po.completion_percentage}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                    <div
                      className={`h-full transition-all duration-500 ${
                        po.status === 'COMPLETED' ? 'bg-emerald-500' : 'bg-blue-500'
                      }`}
                      style={{ width: `${Math.min(100, po.completion_percentage)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Expanded Line Items Table */}
              {isExpanded && (
                <div className="border-t border-slate-800 bg-slate-950/40 p-5">
                  <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                    Line Items ({po.items.length})
                  </h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-slate-300">
                      <thead className="text-[11px] uppercase font-mono text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="pb-2.5">Component SKU</th>
                          <th className="pb-2.5">Product Name</th>
                          <th className="pb-2.5 text-right">Expected</th>
                          <th className="pb-2.5 text-right">Received</th>
                          <th className="pb-2.5 text-right">Remaining</th>
                          <th className="pb-2.5 text-right">Unit Price</th>
                          <th className="pb-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 font-mono">
                        {po.items.map((item) => {
                          const isComplete = item.received_quantity >= item.expected_quantity;
                          return (
                            <tr key={item.id} className="hover:bg-slate-900/40">
                              <td className="py-3 font-bold text-white">{item.product_sku}</td>
                              <td className="py-3 font-sans text-slate-200">{item.product_name}</td>
                              <td className="py-3 text-right text-slate-300">{item.expected_quantity}</td>
                              <td className="py-3 text-right text-emerald-400 font-bold">{item.received_quantity}</td>
                              <td className="py-3 text-right font-bold text-amber-400">{item.remaining_quantity}</td>
                              <td className="py-3 text-right text-slate-400">
                                {item.unit_price ? `$${item.unit_price.toFixed(2)}` : '—'}
                              </td>
                              <td className="py-3 text-right font-sans">
                                {isComplete ? (
                                  <span className="text-emerald-400 font-semibold flex items-center justify-end gap-1 text-[11px]">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Full
                                  </span>
                                ) : (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setReceivingItem({ po, item });
                                      setReceiveQtyInput(item.remaining_quantity);
                                      if (allBins.length > 0) setReceiveBinId(allBins[0].id);
                                    }}
                                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 ml-auto shadow-sm active:scale-95"
                                  >
                                    <Scale className="w-3.5 h-3.5" />
                                    Receive with Scale
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {purchaseOrders.length === 0 && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-500">
            No purchase orders found matching current criteria.
          </div>
        )}
      </div>

      {/* CREATE PURCHASE ORDER MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-800 pb-4">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Truck className="w-5 h-5 text-blue-500" />
                Create New Purchase Order
              </h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-white text-lg font-mono"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-slate-400 uppercase tracking-wider block mb-1">
                  PO Number
                </label>
                <input
                  type="text"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono text-sm uppercase focus:outline-none focus:border-blue-500"
                  value={newPoNumber}
                  onChange={(e) => setNewPoNumber(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 uppercase tracking-wider block mb-1">
                  Vendor / Supplier Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Apex Fasteners Global"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
                  value={newVendor}
                  onChange={(e) => setNewVendor(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400 uppercase tracking-wider block mb-1">
                Order Notes (Optional)
              </label>
              <input
                type="text"
                placeholder="Shipping instructions or project reference"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
              />
            </div>

            {/* Line Items */}
            <div className="space-y-3 pt-2">
              <div className="flex justify-between items-center">
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Ordered Products
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setNewItems([...newItems, { productId: 0, expectedQuantity: 1000, unitPrice: 0.1 }])
                  }
                  className="text-xs text-blue-400 hover:text-blue-300 font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Line
                </button>
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {newItems.map((item, idx) => (
                  <div key={idx} className="flex gap-2 items-center bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
                    <select
                      className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      value={item.productId}
                      onChange={(e) => {
                        const updated = [...newItems];
                        updated[idx].productId = Number(e.target.value);
                        setNewItems(updated);
                      }}
                    >
                      <option value="0">Select Product...</option>
                      {products.map((p: Product) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.name}
                        </option>
                      ))}
                    </select>

                    <div className="w-24">
                      <input
                        type="number"
                        min="1"
                        placeholder="Qty"
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white font-mono"
                        value={item.expectedQuantity}
                        onChange={(e) => {
                          const updated = [...newItems];
                          updated[idx].expectedQuantity = Math.max(1, Number(e.target.value) || 1);
                          setNewItems(updated);
                        }}
                      />
                    </div>

                    <div className="w-24">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Price $"
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white font-mono"
                        value={item.unitPrice}
                        onChange={(e) => {
                          const updated = [...newItems];
                          updated[idx].unitPrice = Number(e.target.value) || 0;
                          setNewItems(updated);
                        }}
                      />
                    </div>

                    {newItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setNewItems(newItems.filter((_, i) => i !== idx))}
                        className="text-slate-500 hover:text-rose-400 p-1"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!newPoNumber || !newVendor || newItems.some((i) => i.productId === 0) || createMutation.isPending}
                onClick={() => {
                  createMutation.mutate({
                    po_number: newPoNumber,
                    vendor_name: newVendor,
                    notes: newNotes,
                    items: newItems.map((i) => ({
                      product_id: i.productId,
                      expected_quantity: i.expectedQuantity,
                      unit_price: i.unitPrice,
                    })),
                  });
                }}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-md shadow-blue-500/20 disabled:opacity-50"
              >
                Create Purchase Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SCALE RECEIVING MODAL */}
      {receivingItem && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-5">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Scale className="w-5 h-5 text-blue-500" />
                  Weigh & Receive: {receivingItem.item.product_name}
                </h3>
                <span className="text-xs text-slate-400 font-mono">
                  {receivingItem.po.po_number} • Remaining Expected: {receivingItem.item.remaining_quantity} pcs
                </span>
              </div>
              <button
                onClick={() => setReceivingItem(null)}
                className="text-slate-400 hover:text-white font-mono text-lg"
              >
                ✕
              </button>
            </div>

            {/* Live Scale Digital Box */}
            <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 text-center">
              <div className="text-4xl font-black font-mono tracking-tight text-white flex items-baseline justify-center gap-2">
                <span>{currentGross.toFixed(2)}</span>
                <span className="text-xl text-blue-400 font-sans">g</span>
              </div>
              <div className="flex justify-center gap-4 text-xs font-mono text-slate-400 mt-2">
                <span>Gross: {currentGross.toFixed(1)}g</span>
                <span>Tare: {receiveTare.toFixed(1)}g</span>
                <span className="text-blue-300 font-semibold">Net: {currentNet.toFixed(1)}g</span>
              </div>

              {/* Tare & Auto Count from Scale */}
              <div className="flex justify-center gap-2 mt-4">
                <button
                  onClick={() => setReceiveTare(currentGross)}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold"
                >
                  Capture Tare
                </button>
                {calculatedCountFromScale > 0 && (
                  <button
                    onClick={() => setReceiveQtyInput(calculatedCountFromScale)}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold font-mono"
                  >
                    Apply Scale Count ({calculatedCountFromScale} pcs)
                  </button>
                )}
                <button
                  onClick={() => {
                    // Simulate scale weight = remaining expected * APW + tare
                    if (targetApw > 0) {
                      const simGross = receivingItem.item.remaining_quantity * targetApw + receiveTare;
                      setManualWeight(Number(simGross.toFixed(2)));
                    }
                  }}
                  className="px-3 py-1.5 bg-emerald-950 hover:bg-emerald-900 text-emerald-300 border border-emerald-700/50 rounded-lg text-xs font-mono"
                >
                  Simulate Full Batch
                </button>
              </div>
            </div>

            {/* Receiving Form Fields */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-slate-400 uppercase tracking-wider block mb-1">
                  Received Count (Pieces)
                </label>
                <input
                  type="number"
                  min="1"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-blue-500"
                  value={receiveQtyInput}
                  onChange={(e) => setReceiveQtyInput(Number(e.target.value) || 0)}
                />
              </div>

              <div>
                <label className="text-xs text-slate-400 uppercase tracking-wider block mb-1">
                  Destination Storage Bin
                </label>
                <select
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-blue-500"
                  value={receiveBinId}
                  onChange={(e) => setReceiveBinId(Number(e.target.value))}
                >
                  {allBins.map((b: any) => (
                    <option key={b.id} value={b.id}>
                      {b.warehouseName} / {b.code}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400 uppercase tracking-wider block mb-1">
                Receipt Notes
              </label>
              <input
                type="text"
                placeholder="Carton #, delivery note #, condition"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-blue-500"
                value={receiveNotes}
                onChange={(e) => setReceiveNotes(e.target.value)}
              />
            </div>

            {/* Actions */}
            <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setReceivingItem(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={receiveQtyInput <= 0 || receiveBinId === 0 || receiveMutation.isPending}
                onClick={() => receiveMutation.mutate()}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-md shadow-blue-500/20 disabled:opacity-50 flex items-center gap-2"
              >
                {receiveMutation.isPending && <RefreshCw className="w-4 h-4 animate-spin" />}
                Confirm Inward & Update PO
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PurchaseOrdersPage;
