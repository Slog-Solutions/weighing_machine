import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Boxes,
  Plus,
  Scale,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Printer,
  Trash2,
  Layers,
  ArrowRight,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  listKits,
  createKit,
  verifyKitWeight,
  issueKit,
  Kit,
  KitCreate,
  KitWeightVerifyResponse,
} from '../../api/kits';
import { productApi, warehouseApi, scaleApi } from '../../services/api';
import { Product, Warehouse, ScaleDevice } from '../../types';
import { useScaleStream } from '../../hooks/useScaleStream';
import { PrintableLabelModal } from '../../components/Barcode/PrintableLabelModal';
import { soundEffects } from '../../utils/soundEffects';

export const KittingPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'station' | 'catalog'>('station');

  // Queries
  const { data: kits = [], isLoading: loadingKits } = useQuery<Kit[]>({
    queryKey: ['kits'],
    queryFn: () => listKits(),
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

  // Selected scale & live stream
  const activeScale = scales.find((s: ScaleDevice) => s.is_active) || scales[0];
  const activeScaleId = activeScale?.id ?? 1;
  const { reading: liveReading, connected: isScaleConnected } = useScaleStream(activeScaleId);

  // Weighing Station state
  const [selectedKitId, setSelectedKitId] = useState<number | null>(null);
  const [kitsCount, setKitsCount] = useState<number>(1);
  const [packagingTare, setPackagingTare] = useState<number>(0);
  const [manualGrossWeight, setManualGrossWeight] = useState<number | null>(null);
  const [verifyResult, setVerifyResult] = useState<KitWeightVerifyResponse | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<number | undefined>(undefined);
  const [dispatchSuccessMsg, setDispatchSuccessMsg] = useState<string | null>(null);

  // Barcode Label Print Modal
  const [labelModalKit, setLabelModalKit] = useState<Kit | null>(null);

  // Create Kit Modal
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [newKitSku, setNewKitSku] = useState<string>('');
  const [newKitName, setNewKitName] = useState<string>('');
  const [newKitDesc, setNewKitDesc] = useState<string>('');
  const [newKitTare, setNewKitTare] = useState<number>(3.0);
  const [newKitTolerance, setNewKitTolerance] = useState<number>(1.0);
  const [newKitItems, setNewKitItems] = useState<{ productId: number; quantity: number }[]>([
    { productId: 0, quantity: 1 },
  ]);

  // Find currently selected kit
  const selectedKit = kits.find((k) => k.id === selectedKitId) || kits[0] || null;

  useEffect(() => {
    if (selectedKit && selectedKitId === null) {
      setSelectedKitId(selectedKit.id);
      setPackagingTare(selectedKit.packaging_tare_g || 0);
    }
  }, [selectedKit, selectedKitId]);

  // Current weight: either live from scale or manual input
  const currentGrossWeight = manualGrossWeight !== null ? manualGrossWeight : (liveReading?.weight_g ?? 0);

  // Trigger verification when weight or kit changes
  useEffect(() => {
    if (!selectedKit || currentGrossWeight <= 0) {
      setVerifyResult(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await verifyKitWeight(selectedKit.id, {
          measured_gross_g: currentGrossWeight,
          packaging_tare_g: packagingTare,
          kits_count: kitsCount,
        });
        setVerifyResult(res);
        if (res.is_verified) {
          soundEffects.success();
        } else {
          soundEffects.alert();
        }
      } catch (e) {
        console.error('Verification error', e);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [selectedKit?.id, currentGrossWeight, packagingTare, kitsCount]);

  // Issue Kit Mutation
  const issueMutation = useMutation({
    mutationFn: async () => {
      if (!selectedKit) return;
      const idempotencyKey = `KIT-ISSUE-${selectedKit.id}-${Date.now()}`;
      return await issueKit(selectedKit.id, {
        kits_count: kitsCount,
        idempotency_key: idempotencyKey,
        storage_location_id: selectedLocationId,
        notes: `Physical assembly scale verified (±${selectedKit.tolerance_percentage}%)`,
      });
    },
    onSuccess: (data) => {
      if (data) {
        soundEffects.success();
        setDispatchSuccessMsg(data.message);
        queryClient.invalidateQueries({ queryKey: ['inventory'] });
        queryClient.invalidateQueries({ queryKey: ['transactions'] });
        setTimeout(() => setDispatchSuccessMsg(null), 6000);
      }
    },
    onError: (err: any) => {
      soundEffects.alert();
      alert(`Issue Failed: ${err.response?.data?.detail || err.message}`);
    },
  });

  // Create Kit Mutation
  const createMutation = useMutation({
    mutationFn: async (payload: KitCreate) => {
      return await createKit(payload);
    },
    onSuccess: () => {
      soundEffects.success();
      queryClient.invalidateQueries({ queryKey: ['kits'] });
      setShowCreateModal(false);
      setNewKitSku('');
      setNewKitName('');
      setNewKitDesc('');
      setNewKitItems([{ productId: 0, quantity: 1 }]);
    },
    onError: (err: any) => {
      soundEffects.alert();
      alert(`Create Kit Failed: ${err.response?.data?.detail || err.message}`);
    },
  });

  // Calculate live preview theoretical weight in create modal
  const createModalTheoreticalWeight = newKitItems.reduce((acc, item) => {
    const prod = products.find((p: Product) => p.id === item.productId);
    const apw = prod?.active_weight_profile?.average_piece_weight_g ?? 0;
    return acc + apw * item.quantity;
  }, 0);

  // All storage bins for location selector
  const allBins = warehouses.flatMap((w: Warehouse) =>
    (w.locations || []).map((loc: any) => ({
      id: loc.id,
      code: loc.location_code,
      warehouseName: w.name,
    }))
  );

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-3">
            <Boxes className="w-7 h-7 text-blue-500" />
            Assembly Kits & Bill of Materials (BOM)
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Weigh-verify multi-component assembly bags and automatically issue inventory with smart missing-part diagnostics.
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center bg-slate-900 border border-slate-800 p-1 rounded-xl">
          <button
            onClick={() => setActiveTab('station')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all ${
              activeTab === 'station'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Scale className="w-4 h-4" />
            Weighing Station
          </button>
          <button
            onClick={() => setActiveTab('catalog')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all ${
              activeTab === 'catalog'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            BOM Catalog & Builder
          </button>
        </div>
      </div>

      {/* SUCCESS NOTIFICATION */}
      {dispatchSuccessMsg && (
        <div className="bg-emerald-950/80 border border-emerald-500/50 p-4 rounded-xl flex items-center gap-3 text-emerald-200 animate-fade-in shadow-lg">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span className="text-sm font-medium">{dispatchSuccessMsg}</span>
        </div>
      )}

      {/* TAB 1: WEIGHING & VERIFICATION STATION */}
      {activeTab === 'station' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Panel: Kit Selector & BOM Breakdown */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl">
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-2">
                Select Assembly Kit
              </label>
              <select
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-blue-500"
                value={selectedKitId || ''}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setSelectedKitId(id);
                  const found = kits.find((k) => k.id === id);
                  if (found) setPackagingTare(found.packaging_tare_g || 0);
                }}
              >
                {kits.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.sku} — {k.name} ({k.theoretical_unit_weight_g.toFixed(2)}g / unit)
                  </option>
                ))}
              </select>

              {/* Number of Kits & Tare Controls */}
              <div className="grid grid-cols-2 gap-4 mt-4">
                <div>
                  <label className="text-xs text-slate-400 uppercase tracking-wider block mb-1">
                    Kits in Batch
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-blue-500"
                    value={kitsCount}
                    onChange={(e) => setKitsCount(Math.max(1, Number(e.target.value) || 1))}
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400 uppercase tracking-wider block mb-1">
                    Packaging Tare (g)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-blue-500"
                      value={packagingTare}
                      onChange={(e) => setPackagingTare(Math.max(0, Number(e.target.value) || 0))}
                    />
                    <button
                      title="Capture live scale weight as tare"
                      onClick={() => setPackagingTare(currentGrossWeight)}
                      className="px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold shrink-0"
                    >
                      Tare
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Constituent BOM Items List */}
            {selectedKit && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl">
                <div className="flex justify-between items-center mb-3">
                  <h3 className="text-sm font-semibold text-white uppercase tracking-wider">
                    Constituent BOM ({selectedKit.items.length} parts)
                  </h3>
                  <button
                    onClick={() => setLabelModalKit(selectedKit)}
                    className="flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 font-medium"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print Tag
                  </button>
                </div>

                <div className="divide-y divide-slate-800/80">
                  {selectedKit.items.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-semibold text-slate-200 block">{item.product_name}</span>
                        <span className="font-mono text-slate-500 text-[11px]">{item.product_sku}</span>
                      </div>
                      <div className="text-right">
                        <span className="font-mono text-blue-400 font-semibold block">
                          {item.quantity * kitsCount} pcs ({item.quantity} / kit)
                        </span>
                        <span className="font-mono text-slate-400 text-[10px]">
                          APW: {item.apw_g?.toFixed(2) ?? '—'}g | Total: {(item.item_theoretical_weight_g ?? 0 * kitsCount).toFixed(2)}g
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-800 flex justify-between items-center text-xs">
                  <span className="text-slate-400">Target Net Weight:</span>
                  <span className="font-mono font-bold text-white text-sm">
                    {(selectedKit.theoretical_unit_weight_g * kitsCount).toFixed(2)} g
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs text-slate-400 mt-1">
                  <span>Gross Target (+ Tare {packagingTare.toFixed(1)}g):</span>
                  <span className="font-mono font-semibold text-slate-300">
                    {(selectedKit.theoretical_unit_weight_g * kitsCount + packagingTare).toFixed(2)} g
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Right Panel: Live Scale Readout & Verification HUD */}
          <div className="lg:col-span-7 space-y-5">
            {/* Live Scale Digital Display */}
            <div className="bg-slate-950 border border-slate-800 rounded-3xl p-6 shadow-2xl relative overflow-hidden">
              <div className="flex justify-between items-center mb-4">
                <div className="flex items-center gap-2.5">
                  <span className={`w-2.5 h-2.5 rounded-full ${isScaleConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                  <span className="text-xs font-mono text-slate-400 uppercase tracking-wider">
                    {activeScale?.device_name || 'Phoenix SMART Scale'} {isScaleConnected ? '(LIVE 10Hz)' : '(OFFLINE/SIMULATED)'}
                  </span>
                </div>
                {liveReading?.stable && (
                  <span className="bg-emerald-950/80 text-emerald-400 border border-emerald-500/40 text-[10px] px-2 py-0.5 rounded font-mono font-semibold">
                    STABLE
                  </span>
                )}
              </div>

              {/* Digital LED Display */}
              <div className="text-center py-6 bg-slate-900/60 rounded-2xl border border-slate-800/80 mb-5">
                <div className="text-6xl font-black font-mono tracking-tight text-white flex items-baseline justify-center gap-3">
                  <span>{currentGrossWeight.toFixed(2)}</span>
                  <span className="text-2xl text-blue-400 font-medium font-sans">g</span>
                </div>
                <div className="text-xs text-slate-400 font-mono mt-2 flex justify-center gap-6">
                  <span>Gross: {currentGrossWeight.toFixed(2)}g</span>
                  <span>Tare: {packagingTare.toFixed(2)}g</span>
                  <span className="text-blue-300 font-semibold">Net: {Math.max(0, currentGrossWeight - packagingTare).toFixed(2)}g</span>
                </div>
              </div>

              {/* Quick Simulator Buttons (for zero-hardware testing) */}
              <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800/60">
                <span className="font-mono text-[11px]">Hardware Simulation Cues:</span>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      if (!selectedKit) return;
                      const perfectGross = selectedKit.theoretical_unit_weight_g * kitsCount + packagingTare;
                      setManualGrossWeight(Number(perfectGross.toFixed(2)));
                    }}
                    className="px-2.5 py-1 bg-emerald-950 hover:bg-emerald-900 text-emerald-300 border border-emerald-700/50 rounded-lg text-[11px] font-mono"
                  >
                    Simulate Exact Match
                  </button>
                  <button
                    onClick={() => {
                      if (!selectedKit) return;
                      // Subtract 1st component weight
                      const p1Apw = selectedKit.items[0]?.apw_g || 1.25;
                      const missingGross = selectedKit.theoretical_unit_weight_g * kitsCount + packagingTare - p1Apw;
                      setManualGrossWeight(Number(missingGross.toFixed(2)));
                    }}
                    className="px-2.5 py-1 bg-rose-950 hover:bg-rose-900 text-rose-300 border border-rose-700/50 rounded-lg text-[11px] font-mono"
                  >
                    Simulate Missing Part
                  </button>
                  <button
                    onClick={() => setManualGrossWeight(null)}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-[11px]"
                  >
                    Reset Live
                  </button>
                </div>
              </div>
            </div>

            {/* Smart Verification Gauge & Diagnostic Banner */}
            {verifyResult && (
              <div
                className={`p-6 rounded-2xl border transition-all shadow-xl ${
                  verifyResult.is_verified
                    ? 'bg-emerald-950/40 border-emerald-500/50'
                    : verifyResult.status === 'UNDERWEIGHT'
                    ? 'bg-rose-950/40 border-rose-500/50'
                    : 'bg-amber-950/40 border-amber-500/50'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    {verifyResult.is_verified ? (
                      <CheckCircle2 className="w-8 h-8 text-emerald-400 shrink-0" />
                    ) : verifyResult.status === 'UNDERWEIGHT' ? (
                      <XCircle className="w-8 h-8 text-rose-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-8 h-8 text-amber-400 shrink-0" />
                    )}
                    <div>
                      <h4
                        className={`text-lg font-bold tracking-tight ${
                          verifyResult.is_verified
                            ? 'text-emerald-300'
                            : verifyResult.status === 'UNDERWEIGHT'
                            ? 'text-rose-300'
                            : 'text-amber-300'
                        }`}
                      >
                        {verifyResult.is_verified
                          ? 'VERIFICATION PASSED'
                          : `VERIFICATION FAILED (${verifyResult.status})`}
                      </h4>
                      <p className="text-xs text-slate-300 mt-0.5">{verifyResult.diagnostic_message}</p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-xs text-slate-400 block font-mono">Tolerance Allowed</span>
                    <span className="text-sm font-bold font-mono text-white">±{verifyResult.tolerance_percentage}%</span>
                  </div>
                </div>

                {/* Metrics Breakdown Cards */}
                <div className="grid grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-800/80 text-center font-mono">
                  <div className="bg-slate-900/60 p-2.5 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase block">Expected Net</span>
                    <span className="text-sm font-bold text-white">{verifyResult.expected_total_net_g.toFixed(2)}g</span>
                  </div>
                  <div className="bg-slate-900/60 p-2.5 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase block">Measured Net</span>
                    <span className="text-sm font-bold text-blue-300">{verifyResult.measured_net_g.toFixed(2)}g</span>
                  </div>
                  <div className="bg-slate-900/60 p-2.5 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase block">Variance (Δ)</span>
                    <span
                      className={`text-sm font-bold ${
                        Math.abs(verifyResult.weight_delta_g) <= 0.05
                          ? 'text-emerald-400'
                          : verifyResult.weight_delta_g < 0
                          ? 'text-rose-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {verifyResult.weight_delta_g > 0 ? '+' : ''}
                      {verifyResult.weight_delta_g.toFixed(2)}g
                    </span>
                  </div>
                  <div className="bg-slate-900/60 p-2.5 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase block">Error %</span>
                    <span
                      className={`text-sm font-bold ${
                        verifyResult.is_verified ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {verifyResult.error_percentage.toFixed(2)}%
                    </span>
                  </div>
                </div>

                {/* Issue Kit Execution Action */}
                <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-slate-800">
                  <div className="w-full sm:w-auto">
                    <label className="text-[11px] text-slate-400 uppercase tracking-wider block mb-1">
                      Primary Inventory Bin (Auto-balanced if empty)
                    </label>
                    <select
                      className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white text-xs"
                      value={selectedLocationId || ''}
                      onChange={(e) => setSelectedLocationId(Number(e.target.value) || undefined)}
                    >
                      <option value="">Auto-deduct from highest balance bin</option>
                      {allBins.map((b: any) => (
                        <option key={b.id} value={b.id}>
                          {b.warehouseName} / {b.code}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    disabled={!verifyResult.is_verified || issueMutation.isPending}
                    onClick={() => issueMutation.mutate()}
                    className={`w-full sm:w-auto px-6 py-3 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg transition-all ${
                      verifyResult.is_verified
                        ? 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-500/20 active:scale-95'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {issueMutation.isPending ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        Issuing Components...
                      </>
                    ) : (
                      <>
                        <ArrowRight className="w-4 h-4" />
                        Issue & Deduct {kitsCount}x Kit{kitsCount > 1 ? 's' : ''}
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BOM CATALOG & BUILDER */}
      {activeTab === 'catalog' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-base font-semibold text-white">Registered Bill of Materials (BOM)</h2>
            <button
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-xl text-xs font-semibold uppercase tracking-wider shadow-md shadow-blue-500/20"
            >
              <Plus className="w-4 h-4" />
              Create Assembly Kit
            </button>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-300">
                <thead className="bg-slate-950/60 text-xs uppercase font-mono text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-6 py-4">Kit SKU</th>
                    <th className="px-6 py-4">Assembly Name</th>
                    <th className="px-6 py-4">Parts Count</th>
                    <th className="px-6 py-4 text-right">Unit Net Weight</th>
                    <th className="px-6 py-4 text-right">Pkg Tare</th>
                    <th className="px-6 py-4 text-center">Tolerance</th>
                    <th className="px-6 py-4 text-center">Status</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {kits.map((kit) => (
                    <tr key={kit.id} className="hover:bg-slate-800/50 transition-colors">
                      <td className="px-6 py-4 font-mono font-bold text-white">{kit.sku}</td>
                      <td className="px-6 py-4 font-medium text-slate-200">
                        {kit.name}
                        {kit.description && (
                          <span className="block text-xs text-slate-400 font-normal">{kit.description}</span>
                        )}
                      </td>
                      <td className="px-6 py-4 font-mono text-blue-400">
                        {kit.items.reduce((sum, it) => sum + it.quantity, 0)} pcs ({kit.items.length} types)
                      </td>
                      <td className="px-6 py-4 font-mono text-right font-semibold text-white">
                        {kit.theoretical_unit_weight_g.toFixed(2)} g
                      </td>
                      <td className="px-6 py-4 font-mono text-right text-slate-400">
                        {kit.packaging_tare_g.toFixed(1)} g
                      </td>
                      <td className="px-6 py-4 text-center font-mono text-xs text-slate-300">
                        ±{kit.tolerance_percentage}%
                      </td>
                      <td className="px-6 py-4 text-center">
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold ${
                            kit.is_active
                              ? 'bg-emerald-950 text-emerald-400 border border-emerald-800/50'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {kit.is_active ? 'ACTIVE' : 'INACTIVE'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            title="Print Barcode Tag"
                            onClick={() => setLabelModalKit(kit)}
                            className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-lg transition-colors"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => {
                              setSelectedKitId(kit.id);
                              setActiveTab('station');
                            }}
                            className="px-3 py-1 bg-slate-800 hover:bg-blue-600 hover:text-white text-blue-400 rounded-lg text-xs font-semibold transition-colors"
                          >
                            Weigh Now
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {kits.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-6 py-8 text-center text-slate-500">
                        No assembly kits registered yet. Click &quot;Create Assembly Kit&quot; to build your first BOM.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* CREATE KIT MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-800 pb-4">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Plus className="w-5 h-5 text-blue-500" />
                Create New Assembly Kit (BOM)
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
                  Kit SKU (Unique)
                </label>
                <input
                  type="text"
                  placeholder="e.g. KIT-PCB-MOUNT-01"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono text-sm uppercase focus:outline-none focus:border-blue-500"
                  value={newKitSku}
                  onChange={(e) => setNewKitSku(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 uppercase tracking-wider block mb-1">
                  Kit Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. PCB Mounting Hardware Pack"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
                  value={newKitName}
                  onChange={(e) => setNewKitName(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400 uppercase tracking-wider block mb-1">
                Description (Optional)
              </label>
              <input
                type="text"
                placeholder="Pack contents or application notes"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
                value={newKitDesc}
                onChange={(e) => setNewKitDesc(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-slate-400 uppercase tracking-wider block mb-1">
                  Packaging Tare Weight (g)
                </label>
                <input
                  type="number"
                  step="0.1"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-blue-500"
                  value={newKitTare}
                  onChange={(e) => setNewKitTare(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 uppercase tracking-wider block mb-1">
                  Scale Verification Tolerance (±%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="15"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-blue-500"
                  value={newKitTolerance}
                  onChange={(e) => setNewKitTolerance(Number(e.target.value) || 1.0)}
                />
              </div>
            </div>

            {/* BOM Components List */}
            <div className="space-y-3 pt-2">
              <div className="flex justify-between items-center">
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Constituent Components
                </label>
                <button
                  type="button"
                  onClick={() => setNewKitItems([...newKitItems, { productId: 0, quantity: 1 }])}
                  className="text-xs text-blue-400 hover:text-blue-300 font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Part
                </button>
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {newKitItems.map((item, idx) => (
                  <div key={idx} className="flex gap-2 items-center bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
                    <select
                      className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      value={item.productId}
                      onChange={(e) => {
                        const updated = [...newKitItems];
                        updated[idx].productId = Number(e.target.value);
                        setNewKitItems(updated);
                      }}
                    >
                      <option value="0">Select Component...</option>
                      {products.map((p: Product) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.name} (APW: {p.active_weight_profile?.average_piece_weight_g ?? '—'}g)
                        </option>
                      ))}
                    </select>

                    <input
                      type="number"
                      min="1"
                      className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono"
                      value={item.quantity}
                      onChange={(e) => {
                        const updated = [...newKitItems];
                        updated[idx].quantity = Math.max(1, Number(e.target.value) || 1);
                        setNewKitItems(updated);
                      }}
                    />

                    {newKitItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setNewKitItems(newKitItems.filter((_, i) => i !== idx))}
                        className="text-slate-500 hover:text-rose-400 p-1"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Theoretical Net Weight preview */}
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex justify-between items-center text-xs">
                <span className="text-slate-400">Calculated Theoretical Unit Weight:</span>
                <span className="font-mono font-bold text-blue-400 text-sm">
                  {createModalTheoreticalWeight.toFixed(2)} g
                </span>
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
                disabled={!newKitSku || !newKitName || newKitItems.some((i) => i.productId === 0) || createMutation.isPending}
                onClick={() => {
                  createMutation.mutate({
                    sku: newKitSku,
                    name: newKitName,
                    description: newKitDesc,
                    packaging_tare_g: newKitTare,
                    tolerance_percentage: newKitTolerance,
                    items: newKitItems.map((i) => ({ product_id: i.productId, quantity: i.quantity })),
                  });
                }}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-md shadow-blue-500/20 disabled:opacity-50"
              >
                Save Assembly Kit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRINT BARCODE LABEL MODAL */}
      {labelModalKit && (
        <PrintableLabelModal
          isOpen={true}
          onClose={() => setLabelModalKit(null)}
          customLabel={{
            title: labelModalKit.name,
            barcodeValue: labelModalKit.sku,
            unit: 'KIT',
            metaLeftTitle: 'BOM WEIGHT',
            metaLeft: `${labelModalKit.theoretical_unit_weight_g.toFixed(2)} g`,
            metaRightTitle: 'PARTS',
            metaRight: `${labelModalKit.items.length} items`,
          }}
        />
      )}
    </div>
  );
};

export default KittingPage;
