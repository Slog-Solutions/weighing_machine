import React, { useState, useEffect, useRef } from 'react';
import {
  Scale,
  ArrowDownRight,
  ArrowUpRight,
  ClipboardCheck,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  MapPin,
  Check,
  AlertOctagon,
  ScanLine,
  Keyboard,
  ChevronDown,
  ChevronUp,
  Boxes,
  Search,
  Package,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import confetti from 'canvas-confetti';
import { useScaleStream } from '../../hooks/useScaleStream';
import { useBarcodeScanner } from '../../hooks/useBarcodeScanner';
import { productApi, warehouseApi, weighingApi, scaleApi } from '../../services/api';
import { Product, StorageLocation, SessionPreview, WeighingSession, ScaleDevice } from '../../types';
import { soundEffects } from '../../utils/soundEffects';

export const LiveWeighingPage: React.FC = () => {
  const [selectedDeviceId, setSelectedDeviceId] = useState<number>(1);
  const [scaleDevices, setScaleDevices] = useState<ScaleDevice[]>([]);
  const { reading, tare, zero } = useScaleStream(selectedDeviceId);

  // Form selection states
  const [products, setProducts] = useState<Product[]>([]);
  const [locations, setLocations] = useState<StorageLocation[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<number | null>(null);
  const [transactionType, setTransactionType] = useState<'INWARD' | 'OUTWARD' | 'VERIFICATION'>('INWARD');
  const [supplierRef, setSupplierRef] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [showDetails, setShowDetails] = useState<boolean>(false);
  const [productSearch, setProductSearch] = useState<string>('');
  const [scanNotification, setScanNotification] = useState<string | null>(null);

  const prevStableRef = useRef<boolean>(false);

  // Play harmonic chime when reading transitions to stable with non-zero weight
  useEffect(() => {
    if (!prevStableRef.current && reading.stable && reading.net_weight_g > 0) {
      soundEffects.stableChime();
    }
    prevStableRef.current = reading.stable;
  }, [reading.stable, reading.net_weight_g]);

  // Barcode Scanner listener
  useBarcodeScanner({
    onScan: (scanned) => {
      soundEffects.beep();
      const code = scanned.trim().toUpperCase();
      const matchedProd = products.find(
        (p) =>
          p.sku.toUpperCase() === code ||
          p.sku.toUpperCase().replace(/[^A-Z0-9]/g, '') === code.replace(/[^A-Z0-9]/g, '')
      );
      if (matchedProd) {
        setSelectedProductId(matchedProd.id);
        setScanNotification(`Scanned Product: ${matchedProd.name} (${matchedProd.sku})`);
        setTimeout(() => setScanNotification(null), 4000);
        return;
      }

      const matchedLoc = locations.find(
        (l) =>
          l.location_code?.toUpperCase() === code ||
          l.location_code?.toUpperCase().replace(/[^A-Z0-9]/g, '') === code.replace(/[^A-Z0-9]/g, '')
      );
      if (matchedLoc) {
        setSelectedLocationId(matchedLoc.id);
        setScanNotification(`Scanned Bin: ${matchedLoc.location_code}`);
        setTimeout(() => setScanNotification(null), 4000);
        return;
      }

      setScanNotification(`Scanned Code: "${scanned}"`);
      setTimeout(() => setScanNotification(null), 4000);
    },
  });

  // Active Session and Preview states
  const [activeSession, setActiveSession] = useState<WeighingSession | null>(null);
  const [preview, setPreview] = useState<SessionPreview | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [confirming, setConfirming] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Load initial products, locations, and scales
  useEffect(() => {
    const loadData = async () => {
      try {
        const [prodList, locList, scaleList] = await Promise.all([
          productApi.getProducts({ is_active: true }),
          warehouseApi.getLocations(),
          scaleApi.getScales(),
        ]);
        setProducts(prodList);
        setLocations(locList);
        setScaleDevices(scaleList);

        if (prodList.length > 0 && !selectedProductId) {
          setSelectedProductId(prodList[0].id);
        }
        if (locList.length > 0 && !selectedLocationId) {
          setSelectedLocationId(locList[0].id);
        }
        if (scaleList.length > 0) {
          setSelectedDeviceId(scaleList[0].id);
        }
      } catch (err: any) {
        setErrorMessage('Failed to load products or scale devices');
      }
    };
    loadData();
  }, []);

  const selectedProduct = products.find((p) => p.id === selectedProductId) || null;
  const activeApw = selectedProduct?.active_weight_profile?.average_piece_weight_g || 0;

  // Manage Weighing Session creation/switch
  useEffect(() => {
    if (!selectedProductId || !selectedLocationId) return;

    let isMounted = true;
    const startSession = async () => {
      try {
        setLoading(true);
        setErrorMessage(null);
        const session = await weighingApi.createSession({
          product_id: selectedProductId,
          storage_location_id: selectedLocationId,
          transaction_type: transactionType,
          device_id: selectedDeviceId,
        });
        if (isMounted) {
          setActiveSession(session);
        }
      } catch (e: any) {
        if (isMounted) {
          setErrorMessage(e.response?.data?.detail || e.message || 'Failed to start weighing session');
          setActiveSession(null);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    startSession();

    return () => {
      isMounted = false;
    };
  }, [selectedProductId, selectedLocationId, transactionType, selectedDeviceId]);

  // Polling Preview computation from backend while session is active
  useEffect(() => {
    if (!activeSession) {
      setPreview(null);
      return;
    }

    const fetchPreview = async () => {
      try {
        const prev = await weighingApi.getPreview(activeSession.id);
        setPreview(prev);
      } catch (e) {
        // ignore periodic polling errors
      }
    };

    fetchPreview();
    const interval = setInterval(fetchPreview, 250);
    return () => clearInterval(interval);
  }, [activeSession, reading.gross_weight_g, reading.stable]);

  // Capture Container Tare
  const handleCaptureTare = async () => {
    if (!activeSession) return;
    try {
      setErrorMessage(null);
      const updated = await weighingApi.captureTare(activeSession.id, reading.gross_weight_g);
      setActiveSession(updated);
      await tare(reading.gross_weight_g);
      soundEffects.beep();
    } catch (e: any) {
      setErrorMessage(e.response?.data?.detail || 'Failed to capture tare');
    }
  };

  // Zero Container Tare
  const handleResetTare = async () => {
    if (!activeSession) return;
    try {
      const updated = await weighingApi.captureTare(activeSession.id, 0.0);
      setActiveSession(updated);
      await tare(0.0);
    } catch (e: any) {
      setErrorMessage(e.response?.data?.detail || 'Failed to reset tare');
    }
  };

  // Confirm Weighing Transaction
  const handleConfirm = async () => {
    if (!activeSession || !preview || !preview.is_confirmable) return;

    try {
      setConfirming(true);
      setErrorMessage(null);
      setSuccessMessage(null);

      const idempotencyKey = `CONFIRM-${activeSession.id}-${Date.now()}`;
      const txn = await weighingApi.confirmSession(activeSession.id, {
        idempotency_key: idempotencyKey,
        supplier_reference: supplierRef,
        notes,
      });

      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.65 },
        colors: ['#3b82f6', '#10b981', '#6366f1'],
      });
      soundEffects.success();

      setSuccessMessage(
        `Done! Transaction #${txn.transaction_number} confirmed. ${
          txn.transaction_type === 'VERIFICATION'
            ? `Stock verified at ${preview.estimated_quantity} pieces.`
            : `${Math.abs(txn.quantity_delta)} pieces ${
                txn.transaction_type === 'INWARD' ? 'received into' : 'issued from'
              } stock.`
        }`
      );

      // Start fresh session
      const newSession = await weighingApi.createSession({
        product_id: selectedProductId!,
        storage_location_id: selectedLocationId!,
        transaction_type: transactionType,
        device_id: selectedDeviceId,
      });
      setActiveSession(newSession);
      setSupplierRef('');
      setNotes('');
    } catch (e: any) {
      soundEffects.alert();
      setErrorMessage(e.response?.data?.detail || e.message || 'Transaction confirmation failed');
    } finally {
      setConfirming(false);
    }
  };

  // Keyboard Hotkeys: Space (Tare), Enter (Confirm), Esc (Reset Tare)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if (e.code === 'Space' && !isInput) {
        e.preventDefault();
        handleCaptureTare();
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (preview?.is_confirmable && !confirming) {
          handleConfirm();
        }
      } else if (e.key === 'Escape' && !isInput) {
        e.preventDefault();
        handleResetTare();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [preview?.is_confirmable, confirming, activeSession, reading.gross_weight_g]);

  const filteredProducts = products.filter(
    (p) =>
      p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.sku.toLowerCase().includes(productSearch.toLowerCase())
  );

  const isConnected = reading.status === 'CONNECTED' && !reading.is_stale;
  const currentTare = activeSession ? activeSession.tare_weight_g : 0;
  const netWeight = Math.max(0, reading.gross_weight_g - currentTare);

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      {/* Notifications */}
      <AnimatePresence>
        {scanNotification && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="p-3.5 rounded-2xl bg-blue-950/90 border border-blue-600 text-blue-200 flex items-center justify-between text-xs font-mono shadow-xl"
          >
            <div className="flex items-center gap-2.5">
              <ScanLine className="w-4 h-4 text-blue-400 shrink-0 animate-pulse" />
              <span>{scanNotification}</span>
            </div>
            <button onClick={() => setScanNotification(null)} className="text-blue-400 hover:text-white text-xs">
              Dismiss
            </button>
          </motion.div>
        )}

        {successMessage && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            className="p-4 rounded-2xl bg-emerald-950/90 border border-emerald-500/80 text-emerald-100 flex items-center justify-between shadow-2xl glow-emerald-box"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                <Check className="w-5 h-5" />
              </div>
              <span className="text-sm font-semibold">{successMessage}</span>
            </div>
            <button
              onClick={() => setSuccessMessage(null)}
              className="text-emerald-400 hover:text-white text-xs font-bold px-3 py-1 rounded-lg bg-emerald-900/60"
            >
              Dismiss
            </button>
          </motion.div>
        )}

        {errorMessage && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="p-4 rounded-2xl bg-rose-950/90 border border-rose-800 text-rose-200 flex items-center justify-between shadow-xl"
          >
            <div className="flex items-center gap-3">
              <AlertOctagon className="w-5 h-5 text-rose-400 shrink-0" />
              <span className="text-sm">{errorMessage}</span>
            </div>
            <button onClick={() => setErrorMessage(null)} className="text-rose-400 hover:text-white text-xs font-bold">
              Dismiss
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Action & Mode Selector Bar */}
      <div className="glass-card rounded-2xl p-3 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20 shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-white tracking-tight">Count Pieces</h1>
            <p className="text-[11px] text-slate-400">Place items on scale to count automatically</p>
          </div>
        </div>

        {/* 3 Large Mode Buttons */}
        <div className="grid grid-cols-3 gap-1.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setTransactionType('INWARD')}
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 border ${
              transactionType === 'INWARD'
                ? 'bg-emerald-600 text-white border-emerald-500 shadow-lg shadow-emerald-600/30'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            <ArrowDownRight className="w-3.5 h-3.5" />
            <span>+ Receive</span>
          </button>

          <button
            type="button"
            onClick={() => setTransactionType('OUTWARD')}
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 border ${
              transactionType === 'OUTWARD'
                ? 'bg-amber-600 text-white border-amber-500 shadow-lg shadow-amber-600/30'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>- Issue</span>
          </button>

          <button
            type="button"
            onClick={() => setTransactionType('VERIFICATION')}
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 border ${
              transactionType === 'VERIFICATION'
                ? 'bg-blue-600 text-white border-blue-500 shadow-lg shadow-blue-600/30'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>✓ Audit</span>
          </button>
        </div>
      </div>

      {/* Main Counting Workspace: 2 Clean Cards */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        {/* ================= CARD 1: PRODUCT PICKER (5 COLS) ================= */}
        <div className="md:col-span-5 glass-card rounded-3xl p-5 space-y-4">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 font-mono block">
            1. Select Component
          </span>

          {/* Searchable Product Dropdown */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3 pointer-events-none" />
              <input
                type="text"
                placeholder="Search SKU or item name..."
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono transition-colors"
              />
            </div>

            <select
              value={selectedProductId || ''}
              onChange={(e) => setSelectedProductId(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-100 focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              {filteredProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
          </div>

          {/* Selected Item Summary Card */}
          {selectedProduct && (
            <motion.div
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-2.5 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-white text-sm">{selectedProduct.name}</span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded-lg bg-blue-950 text-blue-400 border border-blue-900">
                  {selectedProduct.sku}
                </span>
              </div>

              <div className="flex items-center justify-between text-slate-400 pt-1 border-t border-slate-800/80 font-mono">
                <span>Piece Weight (APW):</span>
                <span className={activeApw > 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                  {activeApw > 0 ? `${activeApw.toFixed(4)} g` : 'Not Calibrated'}
                </span>
              </div>

              <div className="flex items-center justify-between text-slate-400 font-mono">
                <span>Bin On-Hand Stock:</span>
                <span className="text-white font-bold">
                  {preview ? preview.current_location_stock.toLocaleString() : 0} {selectedProduct.unit}
                </span>
              </div>
            </motion.div>
          )}

          {/* Storage Bin Dropdown */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-slate-500" />
              Storage Bin / Shelf
            </label>
            <select
              value={selectedLocationId || ''}
              onChange={(e) => setSelectedLocationId(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.location_code} ({loc.description || loc.location_type})
                </option>
              ))}
            </select>
          </div>

          {/* Optional Details Toggle */}
          <div className="pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => setShowDetails(!showDetails)}
              className="w-full flex items-center justify-between text-[11px] text-slate-400 hover:text-slate-200 py-1 transition-colors"
            >
              <span>+ Add Notes / Supplier PO</span>
              {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            <AnimatePresence>
              {showDetails && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="space-y-2 pt-2 text-xs"
                >
                  <input
                    type="text"
                    placeholder="PO Reference (e.g. PO-1024)"
                    value={supplierRef}
                    onChange={(e) => setSupplierRef(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-slate-200 text-xs focus:outline-none focus:border-blue-500"
                  />
                  <input
                    type="text"
                    placeholder="Operator Notes (optional)"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-slate-200 text-xs focus:outline-none focus:border-blue-500"
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* ================= CARD 2: SCALE READOUT & ACTION (7 COLS) ================= */}
        <div className="md:col-span-7 glass-card rounded-3xl p-6 space-y-6">
          {/* Header Strip with Live Stability */}
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 font-mono">
              2. Scale Measurement & Count
            </span>

            {/* Live Sensor State Badge */}
            <div
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold transition-all ${
                reading.stable
                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-600/80 glow-emerald-box'
                  : 'bg-amber-950 text-amber-300 border border-amber-600/80'
              }`}
            >
              {reading.stable ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>STABLE & READY</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                  <span>SETTLING...</span>
                </>
              )}
            </div>
          </div>

          {/* THE HERO COUNT DISPLAY */}
          <div className="p-6 rounded-3xl bg-slate-950/90 border border-slate-800/80 flex flex-col items-center justify-center text-center">
            <span className="text-xs font-mono uppercase tracking-widest text-slate-500 mb-1">
              Estimated Piece Count
            </span>

            <div className="flex items-baseline gap-2 my-1">
              <motion.span
                key={preview?.estimated_quantity || 0}
                initial={{ scale: 0.95 }}
                animate={{ scale: 1 }}
                className="text-7xl sm:text-8xl font-black font-mono-num text-white tracking-tight"
              >
                {preview ? preview.estimated_quantity.toLocaleString() : 0}
              </motion.span>
              <span className="text-2xl font-bold text-blue-400">
                {selectedProduct?.unit || 'Pieces'}
              </span>
            </div>

            {/* Live Scale Sub-weights */}
            <div className="flex items-center gap-3 text-xs font-mono text-slate-400 mt-2">
              <span>
                Net Weight: <strong className="text-emerald-400">{netWeight.toFixed(2)} g</strong>
              </span>
              <span className="text-slate-600">•</span>
              <span>
                Tare: <strong className="text-amber-400">{currentTare.toFixed(1)} g</strong>
              </span>
            </div>
          </div>

          {/* Tare & Zero Quick Action Buttons */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleCaptureTare}
              disabled={!activeSession}
              className="py-3 px-4 rounded-xl text-xs font-bold bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-40 cursor-pointer"
            >
              <Scale className="w-4 h-4 text-amber-400" />
              <span>Tare Empty Container</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-950 text-amber-400 border border-amber-800/60 font-mono">
                Space
              </span>
            </button>

            <button
              type="button"
              onClick={handleResetTare}
              disabled={!activeSession}
              className="py-3 px-4 rounded-xl text-xs font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700/80 flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-slate-400" />
              <span>Reset Tare</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-900 text-slate-400 border border-slate-800 font-mono">
                Esc
              </span>
            </button>
          </div>

          {/* BIG CONFIRM BUTTON */}
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!preview?.is_confirmable || confirming}
            className={`w-full py-4 px-6 rounded-2xl font-bold text-base tracking-wide flex items-center justify-center gap-3 transition-all duration-300 shadow-xl ${
              preview?.is_confirmable
                ? 'bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white shadow-emerald-500/25 active:scale-98 glow-emerald-box cursor-pointer'
                : 'bg-slate-800/70 text-slate-500 border border-slate-800 cursor-not-allowed'
            }`}
          >
            {confirming ? (
              <>
                <RefreshCw className="w-5 h-5 animate-spin" />
                <span>Saving to Stock...</span>
              </>
            ) : preview?.is_confirmable ? (
              <>
                <Check className="w-5 h-5" />
                <span>
                  Confirm {transactionType === 'INWARD' ? '+ Receive' : transactionType === 'OUTWARD' ? '- Issue' : '✓ Audit'}{' '}
                  {preview.estimated_quantity.toLocaleString()} {selectedProduct?.unit || 'Pieces'}
                </span>
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-black/20 text-white border border-white/20">
                  Ctrl+Enter
                </span>
              </>
            ) : (
              <>
                <Scale className="w-5 h-5 text-slate-500" />
                <span>
                  {!reading.stable
                    ? 'Waiting for Scale to Settle...'
                    : netWeight <= 0
                    ? 'Place Items on Scale'
                    : 'Reading Not Ready'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
