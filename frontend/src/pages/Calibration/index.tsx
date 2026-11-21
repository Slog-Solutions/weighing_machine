import React, { useState, useEffect } from 'react';
import {
  Compass,
  Scale,
  CheckCircle2,
  AlertTriangle,
  History,
  RotateCcw,
  Sparkles,
  Check,
  AlertOctagon,
  RefreshCw,
  Info,
  Layers,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import confetti from 'canvas-confetti';
import { productApi, calibrationApi } from '../../services/api';
import { Product, WeightProfile } from '../../types';
import { useScaleStream } from '../../hooks/useScaleStream';
import { soundEffects } from '../../utils/soundEffects';

export const CalibrationPage: React.FC = () => {
  const { reading, tare, zero } = useScaleStream(1);

  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [profiles, setProfiles] = useState<WeightProfile[]>([]);

  // Calibration Form Inputs
  const [profileName, setProfileName] = useState<string>('Standard Calibration');
  const [lotNumber, setLotNumber] = useState<string>('');
  const [refQty, setRefQty] = useState<number>(100);
  const [sampleWeightG, setSampleWeightG] = useState<number>(100.0);
  const [containerTareG, setContainerTareG] = useState<number>(0.0);
  const [useLiveWeight, setUseLiveWeight] = useState<boolean>(true);
  const [isCustomQty, setIsCustomQty] = useState<boolean>(false);

  // Computed state
  const [computedApw, setComputedApw] = useState<number>(1.0);
  const [qualityWarning, setQualityWarning] = useState<string | null>(null);
  const [isSuitable, setIsSuitable] = useState<boolean>(true);

  const [saving, setSaving] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Load products
  useEffect(() => {
    const loadProducts = async () => {
      try {
        const prods = await productApi.getProducts({ is_active: true });
        setProducts(prods);
        if (prods.length > 0 && !selectedProductId) {
          setSelectedProductId(prods[0].id);
        }
      } catch (e) {
        setErrorMessage('Failed to load products');
      }
    };
    loadProducts();
  }, []);

  // Load profile history when product changes
  useEffect(() => {
    if (!selectedProductId) return;
    const loadProfiles = async () => {
      try {
        const hist = await calibrationApi.getProfiles(selectedProductId);
        setProfiles(hist);
      } catch (e) {
        console.error('Failed to load weight profiles', e);
      }
    };
    loadProfiles();
  }, [selectedProductId]);

  // Sync sample weight with live scale reading if toggle is enabled
  useEffect(() => {
    if (useLiveWeight) {
      const net = Math.max(0, reading.gross_weight_g - containerTareG);
      setSampleWeightG(Number(net.toFixed(2)));
    }
  }, [useLiveWeight, reading.gross_weight_g, containerTareG]);

  // Recalculate APW and suitability whenever sample weight or quantity changes
  useEffect(() => {
    if (refQty <= 0 || sampleWeightG <= 0) {
      setComputedApw(0);
      return;
    }

    const calc = async () => {
      try {
        const res = await calibrationApi.calculatePreview({
          reference_quantity: refQty,
          reference_net_weight_g: sampleWeightG,
          scale_division_g: 1.0,
        });
        setComputedApw(res.average_piece_weight_g);
        setQualityWarning(res.quality_warning);
        setIsSuitable(res.is_suitable);
      } catch (e) {
        const localApw = sampleWeightG / refQty;
        setComputedApw(localApw);
      }
    };
    calc();
  }, [sampleWeightG, refQty]);

  // Capture Container Tare
  const handleCaptureTare = async () => {
    setContainerTareG(reading.gross_weight_g);
    await tare(reading.gross_weight_g);
    soundEffects.beep();
  };

  const handleResetTare = async () => {
    setContainerTareG(0.0);
    await tare(0.0);
  };

  // Save new calibration profile
  const handleSaveProfile = async (activateImmediately: boolean = true) => {
    if (!selectedProductId) return;
    if (refQty <= 0 || sampleWeightG <= 0) {
      setErrorMessage('Reference quantity and sample weight must both be greater than 0');
      return;
    }

    try {
      setSaving(true);
      setErrorMessage(null);
      setSuccessMessage(null);

      const created = await calibrationApi.createProfile(selectedProductId, {
        profile_name: profileName || `Lot-${lotNumber || 'Default'} Calibration`,
        lot_number: lotNumber || undefined,
        reference_quantity: refQty,
        reference_net_weight_g: sampleWeightG,
        average_piece_weight_g: computedApw,
        is_active: activateImmediately,
        sample_count: 1,
      });

      confetti({
        particleCount: 70,
        spread: 60,
        origin: { y: 0.6 },
        colors: ['#3b82f6', '#10b981', '#6366f1'],
      });
      soundEffects.success();

      setSuccessMessage(`New calibration saved! APW: ${created.average_piece_weight_g.toFixed(4)} g per piece.`);

      // Refresh profiles list and products
      const [hist, prods] = await Promise.all([
        calibrationApi.getProfiles(selectedProductId),
        productApi.getProducts({ is_active: true }),
      ]);
      setProfiles(hist);
      setProducts(prods);
    } catch (e: any) {
      soundEffects.alert();
      setErrorMessage(e.response?.data?.detail || e.message || 'Failed to save calibration profile');
    } finally {
      setSaving(false);
    }
  };

  // Activate an existing historical profile
  const handleActivateProfile = async (profileId: number) => {
    if (!selectedProductId) return;
    try {
      await calibrationApi.activateProfile(profileId);
      const [hist, prods] = await Promise.all([
        calibrationApi.getProfiles(selectedProductId),
        productApi.getProducts({ is_active: true }),
      ]);
      setProfiles(hist);
      setProducts(prods);
      soundEffects.beep();
      setSuccessMessage('Calibration profile activated as primary weight reference.');
    } catch (e: any) {
      setErrorMessage(e.response?.data?.detail || 'Failed to activate profile');
    }
  };

  const selectedProd = products.find((p) => p.id === selectedProductId);
  const isConnected = reading.status === 'CONNECTED' && !reading.is_stale;
  const netWeight = Math.max(0, reading.gross_weight_g - containerTareG);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* Header Banner */}
      <div className="glass-card rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/25 shrink-0">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">
              Average Piece Weight (APW) Calibration
            </h1>
            <p className="text-xs text-slate-400">
              Measure a sample of 10, 50, or 100 parts to calibrate precise weight-counting
            </p>
          </div>
        </div>

        {/* 4 Step Visual Workflow Breadcrumbs */}
        <div className="flex items-center gap-1.5 text-xs font-mono">
          <span className="px-2.5 py-1 rounded-lg bg-blue-600/10 text-blue-400 border border-blue-500/30 font-semibold">
            1. Select Item
          </span>
          <span className="text-slate-600">➔</span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-600/10 text-amber-400 border border-amber-500/30 font-semibold">
            2. Tare Bin
          </span>
          <span className="text-slate-600">➔</span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-600/10 text-emerald-400 border border-emerald-500/30 font-semibold">
            3. Count Sample
          </span>
          <span className="text-slate-600">➔</span>
          <span className="px-2.5 py-1 rounded-lg bg-indigo-600/10 text-indigo-400 border border-indigo-500/30 font-semibold">
            4. Save
          </span>
        </div>
      </div>

      {/* Notifications */}
      <AnimatePresence>
        {successMessage && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="p-4 rounded-2xl bg-emerald-950/80 border border-emerald-600/80 text-emerald-100 flex items-center justify-between shadow-2xl glow-emerald-box"
          >
            <div className="flex items-center gap-3">
              <Check className="w-5 h-5 text-emerald-400 shrink-0" />
              <span className="text-sm font-medium">{successMessage}</span>
            </div>
            <button onClick={() => setSuccessMessage(null)} className="text-emerald-400 hover:text-white text-xs font-bold px-2 py-1">
              Dismiss
            </button>
          </motion.div>
        )}

        {errorMessage && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="p-4 rounded-2xl bg-rose-950/80 border border-rose-800 text-rose-200 flex items-center justify-between shadow-lg"
          >
            <div className="flex items-center gap-3">
              <AlertOctagon className="w-5 h-5 text-rose-400 shrink-0" />
              <span className="text-sm">{errorMessage}</span>
            </div>
            <button onClick={() => setErrorMessage(null)} className="text-rose-400 hover:text-white text-xs">
              Dismiss
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ================= LEFT COLUMN: CALIBRATION SETUP (7 COLS) ================= */}
        <div className="lg:col-span-7 space-y-5">
          <div className="glass-card rounded-2xl p-5 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <h2 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                <Compass className="w-4 h-4 text-blue-400" />
                Step 1: Target Product & Sample Size
              </h2>
            </div>

            {/* Product Selector */}
            <div>
              <label className="text-xs font-medium text-slate-400 block mb-1">Target Component Product</label>
              <select
                value={selectedProductId || ''}
                onChange={(e) => setSelectedProductId(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku}){' '}
                    {p.active_weight_profile
                      ? `[Active: ${p.active_weight_profile.average_piece_weight_g.toFixed(3)}g]`
                      : '[Uncalibrated]'}
                  </option>
                ))}
              </select>
            </div>

            {/* Reference Sample Quantity Quick Buttons */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-medium text-slate-400 block">
                  Sample Count (Known Number of Physical Pieces)
                </label>
                <span className="text-[11px] font-mono text-blue-400 font-semibold">
                  Selected: {refQty} {refQty === 1 ? 'Piece (Single Unit)' : 'Pieces'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {[
                  { qty: 1, label: '1 Piece', sub: '' },
                  { qty: 10, label: '10 Pieces', sub: '' },
                  { qty: 25, label: '25 Pieces', sub: '' },
                  { qty: 50, label: '50 Pieces', sub: '' },
                  { qty: 100, label: '100 Pieces', sub: '' },
                ].map(({ qty, label, sub }) => (
                  <button
                    key={qty}
                    type="button"
                    onClick={() => {
                      setRefQty(qty);
                      setIsCustomQty(false);
                    }}
                    className={`py-2 px-2 rounded-xl text-xs font-bold transition-all border flex flex-col items-center justify-center gap-0.5 cursor-pointer ${refQty === qty && !isCustomQty
                      ? 'bg-gradient-to-tr from-blue-600 to-indigo-600 text-white border-blue-500 shadow-md shadow-blue-500/30'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700 hover:text-slate-200'
                      }`}
                  >
                    <span>{label}</span>
                    {sub && (
                      <span className="text-[9px] font-mono opacity-80 uppercase tracking-tighter">
                        {sub}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {/* Optional Custom Count Input */}
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCustomQty(!isCustomQty)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${isCustomQty
                    ? 'bg-blue-600/20 text-blue-300 border-blue-500/50'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-300'
                    }`}
                >
                  Custom Count...
                </button>
                {isCustomQty && (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={refQty}
                      onChange={(e) => setRefQty(Math.max(1, Number(e.target.value) || 1))}
                      placeholder="e.g. 5"
                      className="w-24 bg-slate-950 border border-blue-500 rounded-lg px-2.5 py-1 text-xs text-white font-mono focus:outline-none"
                      autoFocus
                    />
                    <span className="text-xs text-slate-400 font-mono">pieces in sample</span>
                  </div>
                )}
              </div>
            </div>

            {/* Tare Container Box */}
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400 font-medium">Empty Box / Container Tare:</span>
                <span className="font-mono font-bold text-amber-400">{containerTareG.toFixed(2)} g</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCaptureTare}
                  className="py-2.5 px-3 rounded-xl text-xs font-bold bg-amber-600/10 hover:bg-amber-600/20 text-amber-300 border border-amber-500/40 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Scale className="w-3.5 h-3.5 text-amber-400" />
                  Capture Tare
                </button>
                <button
                  type="button"
                  onClick={handleResetTare}
                  className="py-2.5 px-3 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 border border-slate-700 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Tare
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Place your empty container on the scale and press Capture Tare before putting the {refQty === 1 ? 'single unit piece' : `${refQty} parts`} in.
              </p>
            </div>

            {/* Lot Number & Profile Name */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-xs font-medium text-slate-400 block mb-1">Calibration Profile Name</label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-400 block mb-1">Lot / Batch # (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. LOT-2026-A"
                  value={lotNumber}
                  onChange={(e) => setLotNumber(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* ================= RIGHT COLUMN: LIVE SCALE & APW RESULT (5 COLS) ================= */}
        <div className="lg:col-span-5 space-y-5">
          {/* Live Weight Readout */}
          <div className="glass-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 font-mono">
                Scale Platform Sample
              </span>
              <div
                className={`flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold ${reading.stable
                  ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                  : 'bg-amber-950 text-amber-400 border border-amber-800'
                  }`}
              >
                {reading.stable ? <CheckCircle2 className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                {reading.stable ? 'STABLE' : 'SETTLING'}
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-slate-950/90 border border-slate-800 text-center">
              <span className="text-[10px] text-slate-500 uppercase tracking-widest block font-mono">
                Net Sample Weight
              </span>
              <div className="text-5xl font-black font-mono-num text-emerald-400 scale-glow-green my-1">
                {netWeight.toFixed(2)}{' '}
                <span className="text-xl text-emerald-500 font-sans">g</span>
              </div>
              <div className="text-[11px] text-slate-500 font-mono mt-1">
                Gross: {reading.gross_weight_g.toFixed(2)}g | Tare: {containerTareG.toFixed(2)}g
              </div>
            </div>
          </div>

          {/* CALCULATED APW HERO CARD */}
          <div className="glass-card rounded-2xl p-5 space-y-4 glow-blue-box">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-400" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-200 font-mono">
                  Calculated Average Piece Weight
                </span>
              </div>
            </div>

            <div className="text-center py-2">
              <div className="text-4xl md:text-5xl font-black font-mono-num text-white tracking-tight">
                {computedApw.toFixed(4)} <span className="text-lg font-semibold text-blue-400">g / pc</span>
              </div>
              <div className="text-xs text-slate-400 font-mono mt-1">
                Formula: {netWeight.toFixed(2)}g ÷ {refQty} {refQty === 1 ? 'piece' : 'pieces'} = {computedApw.toFixed(4)}g
              </div>
            </div>

            {qualityWarning && (
              <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-800 text-amber-200 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{qualityWarning}</span>
              </div>
            )}

            {/* SAVE BUTTON */}
            <button
              type="button"
              onClick={() => handleSaveProfile(true)}
              disabled={saving || netWeight <= 0 || !reading.stable}
              className={`w-full py-3.5 px-4 rounded-xl font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-all shadow-lg ${netWeight > 0 && reading.stable
                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-blue-500/25 cursor-pointer glow-blue-box'
                : 'bg-slate-800 text-slate-500 border border-slate-800 cursor-not-allowed'
                }`}
            >
              {saving ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Saving Calibration Profile...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Save & Activate Profile ({computedApw.toFixed(4)} g)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Historical Profiles Table */}
      {profiles.length > 0 && (
        <div className="glass-card rounded-2xl overflow-hidden border border-slate-800/80 shadow-xl">
          <div className="p-4 border-b border-slate-800/80 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-blue-400" />
              <h3 className="font-bold text-white text-sm">Calibration Profile History</h3>
            </div>
            <span className="text-xs text-slate-400 font-mono">
              Product: {selectedProd?.name}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">Profile Name</th>
                  <th className="py-3 px-4">Lot #</th>
                  <th className="py-3 px-4">Sample Qty</th>
                  <th className="py-3 px-4">Sample Weight</th>
                  <th className="py-3 px-4 text-right">APW (g)</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {profiles.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-850/40 transition-colors">
                    <td className="py-3 px-4 font-bold text-white">{p.profile_name}</td>
                    <td className="py-3 px-4 text-slate-400">{p.lot_number || 'Default'}</td>
                    <td className="py-3 px-4">{p.reference_quantity} pcs</td>
                    <td className="py-3 px-4">{p.reference_net_weight_g.toFixed(2)} g</td>
                    <td className="py-3 px-4 text-right font-bold text-emerald-400">
                      {p.average_piece_weight_g.toFixed(4)} g
                    </td>
                    <td className="py-3 px-4 text-center">
                      {p.is_active ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-950 text-emerald-400 border border-emerald-800">
                          ACTIVE
                        </span>
                      ) : (
                        <span className="text-slate-500">Archived</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {!p.is_active && (
                        <button
                          onClick={() => handleActivateProfile(p.id)}
                          className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-blue-400 transition-colors"
                        >
                          Make Active
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
