import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Scale,
  Package,
  ArrowDownRight,
  AlertTriangle,
  Boxes,
  Compass,
  CheckCircle2,
  Activity,
  History,
  Sparkles,
  Truck,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { reportApi, inventoryApi } from '../../services/api';
import { DashboardReport, InventoryTransaction } from '../../types';
import { useScaleStream } from '../../hooks/useScaleStream';
import { useAuth } from '../../context/AuthContext';

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [metrics, setMetrics] = useState<DashboardReport | null>(null);
  const [recentTxns, setRecentTxns] = useState<InventoryTransaction[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const { reading, tare, zero, usbConnected, usbPortLabel } = useScaleStream(1);

  const isConnected = usbConnected || (reading.status === 'CONNECTED' && !reading.is_stale);

  useEffect(() => {
    const fetchDashboard = async () => {
      try {
        const [rep, txns] = await Promise.all([
          reportApi.getDashboard(),
          inventoryApi.getTransactions(),
        ]);
        setMetrics(rep);
        setRecentTxns(txns.slice(0, 6));
      } catch (err) {
        console.error('Failed to load dashboard metrics', err);
      } finally {
        setLoading(false);
      }
    };
    fetchDashboard();
  }, []);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* Top Welcome & Hardware Health Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Welcome back, {user?.name?.split(' ')[0] || 'Operator'}
            </h1>
            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 font-semibold font-mono">
              WORKSTATION #1
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Real-time weight-based counting, scale telemetry, and inventory stock movements
          </p>
        </div>

        {/* Quick Launch Buttons */}
        <div className="flex items-center gap-2.5">
          <Link
            to="/calibration"
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 hover:border-slate-700 transition-all shadow-sm"
          >
            <Compass className="w-4 h-4 text-blue-400" />
            <span>Calibrate APW</span>
          </Link>

          <Link
            to="/weighing"
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-lg shadow-blue-500/25 transition-all glow-blue-box"
          >
            <Scale className="w-4 h-4" />
            <span>Open Scale Station</span>
          </Link>
        </div>
      </div>

      {/* 4 Primary Metric KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Stock Pieces */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05, duration: 0.3 }}
          className="glass-card glass-card-hover rounded-2xl p-5 relative overflow-hidden"
        >
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider font-mono">Total Pieces</span>
            <div className="w-8 h-8 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-400">
              <Boxes className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black font-mono-num text-white tracking-tight">
            {metrics ? metrics.total_stock_pieces.toLocaleString() : '0'}
          </div>
          <div className="text-[11px] text-slate-400 mt-2 flex items-center gap-1">
            <span className="text-emerald-400 font-semibold flex items-center">
              <TrendingUp className="w-3 h-3 mr-0.5" /> Synchronized
            </span>
            <span className="text-slate-600">•</span>
            <span>across all bins</span>
          </div>
        </motion.div>

        {/* Total Catalog Products */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12, duration: 0.3 }}
          className="glass-card glass-card-hover rounded-2xl p-5 relative overflow-hidden"
        >
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider font-mono">Active Products</span>
            <div className="w-8 h-8 rounded-xl bg-indigo-500/10 flex items-center justify-center text-indigo-400">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black font-mono-num text-white tracking-tight">
            {metrics ? metrics.total_products : '0'}
          </div>
          <div className="text-[11px] text-slate-400 mt-2">
            Organized in {metrics ? metrics.total_categories : 0} categories
          </div>
        </motion.div>

        {/* Today's Inward Receipts */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.19, duration: 0.3 }}
          className="glass-card glass-card-hover rounded-2xl p-5 relative overflow-hidden"
        >
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider font-mono">Today's Inward</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-400">
              <ArrowDownRight className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black font-mono-num text-emerald-400 tracking-tight">
            +{metrics ? metrics.today_inward_pieces.toLocaleString() : '0'}
          </div>
          <div className="text-[11px] text-slate-400 mt-2">Pieces received today</div>
        </motion.div>

        {/* Low Stock Warnings */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.26, duration: 0.3 }}
          className="glass-card glass-card-hover rounded-2xl p-5 relative overflow-hidden"
        >
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider font-mono">Stock Alerts</span>
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-400">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black font-mono-num text-amber-400 tracking-tight">
            {metrics ? metrics.low_stock_count : '0'}
          </div>
          <div className="text-[11px] text-slate-400 mt-2">
            {metrics ? metrics.out_of_stock_count : 0} items at zero balance
          </div>
        </motion.div>
      </div>

      {/* LIVE SCALE INSTRUMENT QUICK-CARD */}
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.3, duration: 0.3 }}
        className="glass-card rounded-3xl p-6 relative overflow-hidden border border-slate-800 shadow-2xl"
      >
        <div className="flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600/20 to-indigo-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
              <Scale className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-white text-base">Weighing Station #1 (Phoenix SMART 8/20)</h3>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold flex items-center gap-1 ${
                    isConnected
                      ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/60'
                      : 'bg-rose-950 text-rose-300 border border-rose-800'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                    }`}
                  />
                  {usbConnected ? `ONLINE (${usbPortLabel || 'USB'})` : isConnected ? 'ONLINE (AUTO)' : 'DISCONNECTED'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Hardware RS232 Serial • 1.0g division • Capacity 20.00 kg • Active zero and tare available
              </p>
            </div>
          </div>

          <div className="flex items-center gap-6 font-mono text-center">
            {/* Live Weight Display */}
            <div className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800/80 px-6">
              <span className="text-[10px] text-slate-400 uppercase tracking-widest block font-sans font-semibold">
                Live Load
              </span>
              <div className="text-3xl font-black font-mono-num text-emerald-400 scale-glow-green mt-0.5">
                {reading.gross_weight_g.toFixed(2)}{' '}
                <span className="text-base text-emerald-500 font-sans">g</span>
              </div>
            </div>

            {/* Stability */}
            <div className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800/80 px-4">
              <span className="text-[10px] text-slate-400 uppercase tracking-widest block font-sans font-semibold">
                Sensor State
              </span>
              <div
                className={`text-sm font-bold flex items-center justify-center gap-1.5 mt-2 ${
                  reading.stable ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {reading.stable ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>STABLE</span>
                  </>
                ) : (
                  <>
                    <Activity className="w-4 h-4 text-amber-400 animate-spin" />
                    <span>SETTLING</span>
                  </>
                )}
              </div>
            </div>

            {/* Quick Tare & Zero */}
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => tare()}
                disabled={!isConnected}
                className="py-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-xs border border-amber-900/40 flex items-center gap-1.5 transition-colors disabled:opacity-40"
              >
                <Scale className="w-3.5 h-3.5 text-amber-400" />
                Tare
              </button>
              <button
                type="button"
                onClick={() => zero()}
                disabled={!isConnected}
                className="py-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs border border-slate-700 flex items-center gap-1.5 transition-colors disabled:opacity-40"
              >
                <RotateCcw className="w-3.5 h-3.5 text-blue-400" />
                Zero
              </button>
            </div>
          </div>
        </div>
      </motion.div>

      {/* Quick Access Action Tiles */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          to="/weighing"
          className="glass-card glass-card-hover rounded-2xl p-4 flex items-center gap-4 group"
        >
          <div className="w-11 h-11 rounded-xl bg-blue-600/10 group-hover:bg-blue-600/20 text-blue-400 flex items-center justify-center transition-colors shrink-0">
            <Scale className="w-6 h-6" />
          </div>
          <div>
            <div className="font-bold text-sm text-white group-hover:text-blue-400 transition-colors">
              Live Scale Counting
            </div>
            <div className="text-xs text-slate-400 mt-0.5">
              Count pieces automatically by placing them on the platform
            </div>
          </div>
        </Link>

        <Link
          to="/calibration"
          className="glass-card glass-card-hover rounded-2xl p-4 flex items-center gap-4 group"
        >
          <div className="w-11 h-11 rounded-xl bg-emerald-600/10 group-hover:bg-emerald-600/20 text-emerald-400 flex items-center justify-center transition-colors shrink-0">
            <Compass className="w-6 h-6" />
          </div>
          <div>
            <div className="font-bold text-sm text-white group-hover:text-emerald-400 transition-colors">
              Calibrate Piece Weight
            </div>
            <div className="text-xs text-slate-400 mt-0.5">
              Sample 10 or 100 pieces to calculate average piece weight (APW)
            </div>
          </div>
        </Link>

        <Link
          to="/purchase-orders"
          className="glass-card glass-card-hover rounded-2xl p-4 flex items-center gap-4 group"
        >
          <div className="w-11 h-11 rounded-xl bg-indigo-600/10 group-hover:bg-indigo-600/20 text-indigo-400 flex items-center justify-center transition-colors shrink-0">
            <Truck className="w-6 h-6" />
          </div>
          <div>
            <div className="font-bold text-sm text-white group-hover:text-indigo-400 transition-colors">
              Purchase Orders
            </div>
            <div className="text-xs text-slate-400 mt-0.5">
              Receive shipments directly from suppliers with weight validation
            </div>
          </div>
        </Link>
      </div>

      {/* Recent Ledger Activity Table */}
      <div className="glass-card rounded-2xl overflow-hidden border border-slate-800/80 shadow-xl">
        <div className="p-4 border-b border-slate-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-400" />
            <h3 className="font-bold text-white text-sm">Recent Stock Transactions</h3>
          </div>
          <Link
            to="/transactions"
            className="text-xs text-blue-400 hover:text-blue-300 font-semibold transition-colors"
          >
            View Full Ledger →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Transaction #</th>
                <th className="py-3 px-4">Time</th>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 text-right">Quantity</th>
                <th className="py-3 px-4 text-right">Weight</th>
                <th className="py-3 px-4">Storage Bin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {recentTxns.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500 font-sans text-xs">
                    No transactions recorded yet. Start in the Live Weighing Station.
                  </td>
                </tr>
              ) : (
                recentTxns.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-850/40 transition-colors">
                    <td className="py-3 px-4 text-blue-400 font-bold">{tx.transaction_number}</td>
                    <td className="py-3 px-4 text-slate-400">
                      {new Date(tx.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 font-sans font-medium text-white">
                      {tx.product_name}{' '}
                      <span className="text-slate-500 font-mono text-[10px]">({tx.product_sku})</span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          tx.transaction_type === 'INWARD'
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                            : tx.transaction_type === 'OUTWARD'
                            ? 'bg-amber-950 text-amber-400 border border-amber-800'
                            : 'bg-purple-950 text-purple-400 border border-purple-800'
                        }`}
                      >
                        {tx.transaction_type}
                      </span>
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-bold ${
                        tx.quantity_delta > 0 ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {tx.quantity_delta > 0 ? `+${tx.quantity_delta}` : tx.quantity_delta}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-300">
                      {tx.net_weight_g ? `${tx.net_weight_g.toFixed(2)} g` : '-'}
                    </td>
                    <td className="py-3 px-4 text-slate-400">{tx.location_code || 'General'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
