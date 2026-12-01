import React, { useState, useEffect, useMemo } from 'react';
import {
  Boxes,
  Scale,
  Search,
  MapPin,
  AlertTriangle,
  X,
  CheckCircle2,
  ArrowRightLeft,
  ArrowRight,
  Barcode as BarcodeIcon,
  Layers,
  Eye,
  EyeOff,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { inventoryApi, warehouseApi } from '../../services/api';
import { InventoryBalance, Warehouse } from '../../types';
import { soundEffects } from '../../utils/soundEffects';
import { useBarcodeScanner } from '../../hooks/useBarcodeScanner';

export const InventoryPage: React.FC = () => {
  const [balances, setBalances] = useState<InventoryBalance[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [showEmptyBins, setShowEmptyBins] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'BY_BIN' | 'BY_PRODUCT'>('BY_BIN');

  // Adjustment Modal
  const [adjModalOpen, setAdjModalOpen] = useState<boolean>(false);
  const [selectedBalance, setSelectedBalance] = useState<InventoryBalance | null>(null);
  const [physicalQty, setPhysicalQty] = useState<number>(0);
  const [reason, setReason] = useState<string>('');
  const [adjError, setAdjError] = useState<string | null>(null);
  const [adjSuccess, setAdjSuccess] = useState<string | null>(null);

  // Transfer Modal
  const [transferModalOpen, setTransferModalOpen] = useState<boolean>(false);
  const [transferBalance, setTransferBalance] = useState<InventoryBalance | null>(null);
  const [toLocationId, setToLocationId] = useState<number>(0);
  const [transferQty, setTransferQty] = useState<number>(1);
  const [transferNotes, setTransferNotes] = useState<string>('');
  const [transferError, setTransferError] = useState<string | null>(null);
  const [transferSuccess, setTransferSuccess] = useState<string | null>(null);

  // Barcode Scanner Integration
  useBarcodeScanner({
    onScan: (scannedCode) => {
      soundEffects.beep();
      const code = scannedCode.trim();
      if (transferModalOpen) {
        // If transfer modal is open, scan target bin
        const allBins = warehouses.flatMap((w) => w.locations || []);
        const matchedBin = allBins.find((b) => b.location_code.toUpperCase() === code.toUpperCase());
        if (matchedBin) {
          setToLocationId(matchedBin.id);
          soundEffects.stableChime();
        }
      } else {
        // Otherwise search for scanned barcode
        setSearch(code);
      }
    },
  });

  const fetchBalances = async () => {
    try {
      setLoading(true);
      const data = await inventoryApi.getBalances();
      setBalances(data);
      const whData = await warehouseApi.getWarehouses();
      setWarehouses(whData);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBalances();
  }, []);

  const openAdjustmentModal = (b: InventoryBalance) => {
    setSelectedBalance(b);
    setPhysicalQty(b.quantity_on_hand);
    setReason('');
    setAdjError(null);
    setAdjModalOpen(true);
  };

  const openTransferModal = (b: InventoryBalance) => {
    if (b.quantity_on_hand <= 0) return;
    setTransferBalance(b);
    setTransferQty(Math.min(b.quantity_on_hand, 10) || 1);
    setTransferNotes('');
    setTransferError(null);

    // Pick first available destination bin that is not the source
    const allBins = warehouses.flatMap((w) => w.locations || []);
    const dest = allBins.find((loc) => loc.id !== b.storage_location_id);
    setToLocationId(dest ? dest.id : 0);

    setTransferModalOpen(true);
  };

  const handleConfirmTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferBalance) return;
    if (!toLocationId) {
      setTransferError('Please select a valid destination storage bin (or create a second bin in Warehouses).');
      return;
    }
    if (transferQty <= 0) {
      setTransferError('Transfer quantity must be greater than 0.');
      return;
    }
    if (transferQty > transferBalance.quantity_on_hand) {
      setTransferError(`Cannot transfer ${transferQty} pieces. Only ${transferBalance.quantity_on_hand} available in source bin.`);
      return;
    }
    if (toLocationId === transferBalance.storage_location_id) {
      setTransferError('Source and destination storage locations cannot be identical.');
      return;
    }

    try {
      const idempotencyKey = `TRF-${transferBalance.product_id}-${Date.now()}`;
      const res = await inventoryApi.transferStock({
        product_id: transferBalance.product_id,
        from_location_id: transferBalance.storage_location_id,
        to_location_id: toLocationId,
        quantity: transferQty,
        notes: transferNotes || 'Bin-to-bin relocation',
        idempotency_key: idempotencyKey,
      });

      soundEffects.success();
      setTransferModalOpen(false);
      setTransferSuccess(`Successfully transferred ${transferQty} pcs of '${transferBalance.product_name}' (${res.outward_transaction} / ${res.inward_transaction}).`);
      fetchBalances();
    } catch (err: any) {
      soundEffects.alert();
      setTransferError(err.response?.data?.detail || 'Failed to transfer stock');
    }
  };

  const handleConfirmAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBalance) return;
    if (!reason.trim() || reason.trim().length < 3) {
      setAdjError('Please provide a specific audit reason for the physical count adjustment.');
      return;
    }

    try {
      const idempotencyKey = `ADJ-${selectedBalance.product_id}-${Date.now()}`;
      await inventoryApi.adjustStock({
        product_id: selectedBalance.product_id,
        storage_location_id: selectedBalance.storage_location_id,
        physical_quantity: physicalQty,
        reason: reason.trim(),
        idempotency_key: idempotencyKey,
      });

      setAdjModalOpen(false);
      setAdjSuccess(`Stock adjusted to ${physicalQty} pieces.`);
      fetchBalances();
    } catch (err: any) {
      setAdjError(err.response?.data?.detail || 'Failed to adjust stock');
    }
  };

  // Compute true product-wide totals across all bins
  const { productTotalsMap, productSummaries, emptyBinCount, totalPieces, lowStockSkuCount } = useMemo(() => {
    const totals: Record<number, number> = {};
    const grouped: Record<
      number,
      {
        product_id: number;
        product_sku: string;
        product_name: string;
        apw_g?: number;
        minimum_stock: number;
        total_qty: number;
        bins: InventoryBalance[];
      }
    > = {};

    let emptyCount = 0;
    let grandTotal = 0;

    for (const b of balances) {
      totals[b.product_id] = (totals[b.product_id] || 0) + b.quantity_on_hand;
      grandTotal += b.quantity_on_hand;
      if (b.quantity_on_hand <= 0) emptyCount += 1;

      if (!grouped[b.product_id]) {
        grouped[b.product_id] = {
          product_id: b.product_id,
          product_sku: b.product_sku,
          product_name: b.product_name,
          apw_g: b.apw_g,
          minimum_stock: b.minimum_stock,
          total_qty: 0,
          bins: [],
        };
      }
      grouped[b.product_id].total_qty += b.quantity_on_hand;
      grouped[b.product_id].bins.push(b);
    }

    const summaries = Object.values(grouped).sort((a, b) => b.total_qty - a.total_qty);
    const lowCount = summaries.filter((s) => s.total_qty <= s.minimum_stock).length;

    return {
      productTotalsMap: totals,
      productSummaries: summaries,
      emptyBinCount: emptyCount,
      totalPieces: grandTotal,
      lowStockSkuCount: lowCount,
    };
  }, [balances]);

  const filtered = balances.filter((b) => {
    if (!showEmptyBins && b.quantity_on_hand <= 0) return false;
    const q = search.toLowerCase();
    return (
      b.product_name.toLowerCase().includes(q) ||
      b.product_sku.toLowerCase().includes(q) ||
      b.location_code.toLowerCase().includes(q)
    );
  });

  const filteredSummaries = productSummaries.filter((s) => {
    const q = search.toLowerCase();
    return (
      s.product_name.toLowerCase().includes(q) ||
      s.product_sku.toLowerCase().includes(q) ||
      s.bins.some((b) => b.location_code.toLowerCase().includes(q))
    );
  });

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Boxes className="w-6 h-6 text-blue-500" />
            Inventory Balances
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Real-time on-hand piece counts tracked across storage bins &amp; SKU totals
          </p>
        </div>

        <Link
          to="/weighing"
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-lg shadow-blue-500/25 transition-all cursor-pointer glow-blue-box"
        >
          <Scale className="w-4 h-4" />
          Live Scale Transaction
        </Link>
      </div>

      {/* Quick KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="glass-card p-4 rounded-2xl border border-slate-800/80">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Total Stock Pieces</span>
          <div className="text-2xl font-bold font-mono text-white mt-1">{totalPieces.toLocaleString()}</div>
        </div>
        <div className="glass-card p-4 rounded-2xl border border-slate-800/80">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Active Stocked Bins</span>
          <div className="text-2xl font-bold font-mono text-emerald-400 mt-1">
            {(balances.length - emptyBinCount).toLocaleString()}
          </div>
        </div>
        <div className="glass-card p-4 rounded-2xl border border-slate-800/80">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Low / Out SKUs</span>
          <div className="text-2xl font-bold font-mono text-amber-400 mt-1 flex items-center gap-2">
            {lowStockSkuCount}
            {lowStockSkuCount > 0 && <AlertTriangle className="w-4 h-4 text-amber-400" />}
          </div>
        </div>
        <div className="glass-card p-4 rounded-2xl border border-slate-800/80">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Empty Bins (0 pcs)</span>
          <div className="text-2xl font-bold font-mono text-slate-400 mt-1">{emptyBinCount}</div>
        </div>
      </div>

      {adjSuccess && (
        <div className="p-4 rounded-xl bg-emerald-950/80 border border-emerald-600/80 text-emerald-200 flex items-center justify-between shadow-lg glow-emerald-box">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>{adjSuccess}</span>
          </div>
          <button onClick={() => setAdjSuccess(null)} className="text-emerald-400 hover:text-white text-xs font-bold">
            Dismiss
          </button>
        </div>
      )}

      {transferSuccess && (
        <div className="p-4 rounded-xl bg-blue-950/80 border border-blue-600/80 text-blue-200 flex items-center justify-between shadow-lg">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-blue-400 shrink-0" />
            <span className="text-xs font-medium">{transferSuccess}</span>
          </div>
          <button onClick={() => setTransferSuccess(null)} className="text-blue-400 hover:text-white text-xs font-mono">
            ✕
          </button>
        </div>
      )}

      {/* Search & View Controls */}
      <div className="glass-card p-4 rounded-2xl flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-2.5 pointer-events-none" />
          <input
            type="text"
            placeholder="Search by SKU, product name, or location bin code..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono transition-colors"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex rounded-xl bg-slate-950 p-1 border border-slate-800 text-xs font-medium">
            <button
              type="button"
              onClick={() => setViewMode('BY_BIN')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'BY_BIN' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              By Bin
            </button>
            <button
              type="button"
              onClick={() => setViewMode('BY_PRODUCT')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'BY_PRODUCT' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              By Product Summary
            </button>
          </div>

          {viewMode === 'BY_BIN' && emptyBinCount > 0 && (
            <button
              type="button"
              onClick={() => setShowEmptyBins((prev) => !prev)}
              className={`px-3 py-2 rounded-xl text-xs font-mono border flex items-center gap-1.5 transition-all cursor-pointer ${
                showEmptyBins
                  ? 'bg-slate-800 text-white border-slate-600'
                  : 'bg-slate-950 text-slate-400 hover:text-slate-200 border-slate-800'
              }`}
            >
              {showEmptyBins ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showEmptyBins ? `Hide Empty (${emptyBinCount})` : `Show Empty Bins (${emptyBinCount})`}
            </button>
          )}
        </div>
      </div>

      {/* Table of Balances */}
      <div className="glass-card rounded-2xl shadow-xl overflow-hidden border border-slate-800/80">
        <div className="overflow-x-auto">
          {viewMode === 'BY_BIN' ? (
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3.5 px-4">SKU</th>
                  <th className="py-3.5 px-4 font-sans">Product Name</th>
                  <th className="py-3.5 px-4">Location Bin</th>
                  <th className="py-3.5 px-4 text-right">APW</th>
                  <th className="py-3.5 px-4 text-right">Min Stock</th>
                  <th className="py-3.5 px-4 text-right">Bin Qty (SKU Total)</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-500 font-sans">
                      Loading inventory balances...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-500 font-sans">
                      {balances.length > 0 && !showEmptyBins
                        ? `No active non-zero bins match. (${emptyBinCount} empty bins hidden)`
                        : 'No inventory records match your query.'}
                    </td>
                  </tr>
                ) : (
                  filtered.map((b) => {
                    const productTotal = b.total_product_stock ?? productTotalsMap[b.product_id] ?? b.quantity_on_hand;
                    const isBinEmpty = b.quantity_on_hand <= 0;
                    const isProductOut = productTotal <= 0;
                    const isProductLow = productTotal > 0 && productTotal <= b.minimum_stock;

                    return (
                      <tr key={b.id} className="hover:bg-slate-850/40 transition-colors">
                        <td className="py-3.5 px-4 text-blue-400 font-bold">{b.product_sku}</td>
                        <td className="py-3.5 px-4 font-sans font-medium text-white">{b.product_name}</td>
                        <td className="py-3.5 px-4">
                          <span className="text-slate-300 flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-slate-500" />
                            {b.location_code}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right text-slate-400">
                          {b.apw_g ? `${b.apw_g.toFixed(3)} g` : '-'}
                        </td>
                        <td className="py-3.5 px-4 text-right text-slate-400">{b.minimum_stock}</td>
                        <td className="py-3.5 px-4 text-right">
                          <span
                            className={`font-bold text-sm ${
                              isBinEmpty ? 'text-slate-500' : isProductLow ? 'text-amber-400' : 'text-emerald-400'
                            }`}
                          >
                            {b.quantity_on_hand.toLocaleString()}
                          </span>
                          {productTotal !== b.quantity_on_hand && (
                            <span className="text-[10px] text-slate-500 ml-1.5">
                              (Total: {productTotal.toLocaleString()})
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          {isProductOut ? (
                            <span className="px-2 py-0.5 rounded text-[10px] bg-rose-950 text-rose-400 border border-rose-800 font-sans font-semibold">
                              Out of Stock
                            </span>
                          ) : isBinEmpty ? (
                            <span className="px-2 py-0.5 rounded text-[10px] bg-slate-800/80 text-slate-400 border border-slate-700 font-sans font-semibold">
                              Empty Bin
                            </span>
                          ) : isProductLow ? (
                            <span className="px-2 py-0.5 rounded text-[10px] bg-amber-950 text-amber-400 border border-amber-800 font-sans font-semibold">
                              Low Stock
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-950 text-emerald-400 border border-emerald-800 font-sans font-semibold">
                              Optimal
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isBinEmpty}
                              title={
                                isBinEmpty
                                  ? 'No stock in this bin to transfer'
                                  : 'Relocate / transfer pieces to another storage bin'
                              }
                              onClick={() => openTransferModal(b)}
                              className="px-2.5 py-1 rounded bg-blue-950 hover:bg-blue-900 text-blue-400 hover:text-white border border-blue-800/60 text-xs font-sans font-medium flex items-center gap-1 transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-blue-950 disabled:hover:text-blue-400"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                              Transfer
                            </button>
                            <button
                              type="button"
                              onClick={() => openAdjustmentModal(b)}
                              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-xs font-sans font-medium transition-colors"
                            >
                              Adjust
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3.5 px-4">SKU</th>
                  <th className="py-3.5 px-4 font-sans">Product Name</th>
                  <th className="py-3.5 px-4">Stocked Bins</th>
                  <th className="py-3.5 px-4 text-right">APW</th>
                  <th className="py-3.5 px-4 text-right">Min Stock</th>
                  <th className="py-3.5 px-4 text-right">Total On Hand</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-500 font-sans">
                      Loading inventory summary...
                    </td>
                  </tr>
                ) : filteredSummaries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-500 font-sans">
                      No products match your query.
                    </td>
                  </tr>
                ) : (
                  filteredSummaries.map((s) => {
                    const activeBins = s.bins.filter((b) => b.quantity_on_hand > 0);
                    const isOut = s.total_qty <= 0;
                    const isLow = s.total_qty > 0 && s.total_qty <= s.minimum_stock;
                    return (
                      <tr key={s.product_id} className="hover:bg-slate-850/40 transition-colors">
                        <td className="py-3.5 px-4 text-blue-400 font-bold">{s.product_sku}</td>
                        <td className="py-3.5 px-4 font-sans font-medium text-white">{s.product_name}</td>
                        <td className="py-3.5 px-4">
                          {activeBins.length === 0 ? (
                            <span className="text-slate-500 italic font-sans">No stocked bins</span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {activeBins.map((b) => (
                                <span
                                  key={b.id}
                                  className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-slate-200"
                                >
                                  {b.location_code}: <strong className="text-emerald-400">{b.quantity_on_hand}</strong>
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right text-slate-400">
                          {s.apw_g ? `${s.apw_g.toFixed(3)} g` : '-'}
                        </td>
                        <td className="py-3.5 px-4 text-right text-slate-400">{s.minimum_stock}</td>
                        <td
                          className={`py-3.5 px-4 text-right font-bold text-sm ${
                            isOut ? 'text-rose-400' : isLow ? 'text-amber-400' : 'text-emerald-400'
                          }`}
                        >
                          {s.total_qty.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          {isOut ? (
                            <span className="px-2 py-0.5 rounded text-[10px] bg-rose-950 text-rose-400 border border-rose-800 font-sans font-semibold">
                              Out of Stock
                            </span>
                          ) : isLow ? (
                            <span className="px-2 py-0.5 rounded text-[10px] bg-amber-950 text-amber-400 border border-amber-800 font-sans font-semibold">
                              Low Stock
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-950 text-emerald-400 border border-emerald-800 font-sans font-semibold">
                              Optimal
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Stock Adjustment Modal */}
      {adjModalOpen && selectedBalance && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <h3 className="font-bold text-base text-white">Reconcile / Adjust Stock Balance</h3>
              <button onClick={() => setAdjModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {adjError && (
              <div className="p-3 mb-4 rounded-lg bg-rose-950 border border-rose-800 text-rose-200 text-xs">
                {adjError}
              </div>
            )}

            <form onSubmit={handleConfirmAdjustment} className="space-y-4">
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs font-mono space-y-1">
                <div>
                  <span className="text-slate-400">Product: </span>
                  <span className="text-white font-bold">{selectedBalance.product_name}</span>
                </div>
                <div>
                  <span className="text-slate-400">Location: </span>
                  <span className="text-blue-400 font-bold">{selectedBalance.location_code}</span>
                </div>
                <div>
                  <span className="text-slate-400">Current Recorded Balance: </span>
                  <span className="text-amber-400 font-bold">{selectedBalance.quantity_on_hand} pieces</span>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-400 block mb-1">
                  Actual Physical Count Found On Shelf
                </label>
                <input
                  type="number"
                  min={0}
                  value={physicalQty}
                  onChange={(e) => setPhysicalQty(Math.max(0, parseInt(e.target.value) || 0))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xl font-bold font-mono text-white focus:outline-none focus:border-blue-500"
                  required
                />
                <span className="text-xs font-mono text-slate-400 mt-1 block">
                  Variance Delta:{' '}
                  <span
                    className={
                      physicalQty - selectedBalance.quantity_on_hand >= 0
                        ? 'text-emerald-400 font-bold'
                        : 'text-rose-400 font-bold'
                    }
                  >
                    {physicalQty - selectedBalance.quantity_on_hand >= 0 ? '+' : ''}
                    {physicalQty - selectedBalance.quantity_on_hand} pieces
                  </span>
                </span>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-400 block mb-1">
                  Audit Reason (Mandatory for ledger compliance)
                </label>
                <textarea
                  rows={3}
                  placeholder="e.g. Annual physical cycle count recount, damaged box discovery..."
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setAdjModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white rounded-lg shadow-lg shadow-amber-600/20"
                >
                  Confirm Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Transfer Modal */}
      {transferModalOpen && transferBalance && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-blue-500" />
                Transfer Stock Between Storage Bins
              </h3>
              <button onClick={() => setTransferModalOpen(false)} className="text-slate-400 hover:text-white font-mono text-lg">
                ✕
              </button>
            </div>

            {transferError && (
              <div className="p-3 mb-4 rounded-lg bg-rose-950 border border-rose-800 text-rose-200 text-xs">
                {transferError}
              </div>
            )}

            <form onSubmit={handleConfirmTransfer} className="space-y-4">
              {/* Product & Source Bin Info */}
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 text-xs font-mono space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Product:</span>
                  <span className="text-white font-bold text-sm font-sans">{transferBalance.product_name}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">SKU:</span>
                  <span className="text-blue-400 font-bold">{transferBalance.product_sku}</span>
                </div>
                <div className="flex justify-between items-center pt-1 border-t border-slate-800/80">
                  <span className="text-slate-400">Source Bin:</span>
                  <span className="text-amber-400 font-bold">{transferBalance.location_code}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Available at Source:</span>
                  <span className="text-emerald-400 font-bold text-sm">{transferBalance.quantity_on_hand.toLocaleString()} pcs</span>
                </div>
              </div>

              {/* Destination Storage Bin */}
              <div>
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider block mb-1">
                  Destination Storage Bin
                </label>
                <select
                  value={toLocationId}
                  onChange={(e) => setToLocationId(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-blue-500 font-mono"
                  required
                >
                  {warehouses.every(
                    (w) => (w.locations || []).filter((loc) => loc.id !== transferBalance.storage_location_id).length === 0
                  ) ? (
                    <option value={0} disabled>
                      No other storage bins available — add another bin in Warehouses
                    </option>
                  ) : (
                    warehouses.map((w) => {
                      const validBins = (w.locations || []).filter(
                        (loc) => loc.id !== transferBalance.storage_location_id
                      );
                      if (validBins.length === 0) return null;
                      return (
                        <optgroup key={w.id} label={w.name}>
                          {validBins.map((loc) => (
                            <option key={loc.id} value={loc.id}>
                              {loc.location_code} {loc.description ? `(${loc.description})` : ''}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })
                  )}
                </select>
                <span className="text-[11px] text-slate-400 flex items-center gap-1 mt-1 font-mono">
                  <BarcodeIcon className="w-3.5 h-3.5 text-blue-400" />
                  Or scan target bin barcode with handheld scanner
                </span>
              </div>

              {/* Transfer Quantity Input & Shortcut Pills */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                    Quantity to Transfer (Pieces)
                  </label>
                  <div className="flex gap-1">
                    {[10, 50, 100].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setTransferQty(Math.min(transferBalance.quantity_on_hand, num))}
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-mono"
                      >
                        {num}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setTransferQty(transferBalance.quantity_on_hand)}
                      className="px-2 py-0.5 rounded bg-blue-950 hover:bg-blue-900 text-blue-300 border border-blue-800 text-[10px] font-mono font-bold"
                    >
                      All ({transferBalance.quantity_on_hand})
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  min={1}
                  max={transferBalance.quantity_on_hand}
                  value={transferQty}
                  onChange={(e) => setTransferQty(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xl font-bold font-mono text-white focus:outline-none focus:border-blue-500"
                  required
                />
              </div>

              {/* Transfer Notes */}
              <div>
                <label className="text-xs text-slate-400 block mb-1">
                  Transfer Reference / Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Relocating to assembly line staging bin"
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setTransferModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transferQty <= 0 || transferQty > transferBalance.quantity_on_hand}
                  className="px-6 py-2.5 text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white rounded-xl shadow-lg shadow-blue-600/20 uppercase tracking-wider flex items-center gap-2 disabled:opacity-50"
                >
                  <ArrowRight className="w-4 h-4" />
                  Execute Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
