import React from 'react';
import { LogOut, Activity, CheckCircle2, Sparkles, Usb } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useScaleStream } from '../../hooks/useScaleStream';

export const Header: React.FC = () => {
  const { logout } = useAuth();
  const {
    reading,
    tare,
    zero,
    usbConnected,
    usbPortLabel,
    webSerialSupported,
    connectUsbScale,
    disconnectUsbScale,
  } = useScaleStream(1);
  const location = useLocation();

  const isConnected = usbConnected || (reading.status === 'CONNECTED' && !reading.is_stale);

  // Derive human-readable page title
  const getPageTitle = () => {
    switch (location.pathname) {
      case '/':
        return 'System Overview';
      case '/weighing':
        return 'Live Weighing Station';
      case '/inventory':
        return 'Inventory Balances';
      case '/products':
        return 'Products & SKUs';
      case '/calibration':
        return 'Piece Weight Calibration';
      case '/warehouses':
        return 'Warehouses & Bins';
      case '/purchase-orders':
        return 'Purchase Orders';
      case '/kits':
        return 'Assembly Kits (BOM)';
      case '/scales':
        return 'Scale Hardware';
      case '/reports':
        return 'Analytics & Reports';
      case '/audit-logs':
        return 'Security Audit Trail';
      case '/users':
        return 'User Management';
      default:
        return 'SmartScale Workstation';
    }
  };

  return (
    <header className="h-16 bg-slate-900/80 backdrop-blur-md border-b border-slate-800/80 flex items-center justify-between px-6 z-10 shrink-0 sticky top-0">
      {/* Current Page Breadcrumb & Mode */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="text-slate-500 text-xs font-mono">WORKSPACE /</span>
          <span className="font-semibold text-sm text-white tracking-wide">{getPageTitle()}</span>
        </div>

        {location.pathname !== '/weighing' && (
          <Link
            to="/weighing"
            className="hidden md:flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 text-xs font-semibold border border-blue-500/30 transition-colors shadow-sm"
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-400" />
            <span>Open Scale</span>
          </Link>
        )}
      </div>

      {/* Real-Time Scale Telemetry HUD */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-3 px-3.5 py-1.5 rounded-full bg-slate-950/90 border border-slate-800 text-xs font-mono shadow-inner">
          {/* Status Indicator */}
          <div className="flex items-center gap-2" title={usbPortLabel || undefined}>
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'
              }`}
            />
            <span
              className={`font-semibold tracking-wide ${
                isConnected ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {usbConnected
                ? 'USB SCALE LIVE'
                : isConnected
                ? 'SCALE 1 ONLINE'
                : 'SCALE DISCONNECTED'}
            </span>
          </div>

          <span className="text-slate-700">|</span>

          {isConnected ? (
            <>
              {/* Stability Badge */}
              <div className="flex items-center gap-1">
                {reading.stable ? (
                  <span className="text-emerald-400 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> STABLE
                  </span>
                ) : (
                  <span className="text-amber-400 font-semibold flex items-center gap-1">
                    <Activity className="w-3.5 h-3.5 animate-spin" /> SETTLING
                  </span>
                )}
              </div>

              <span className="text-slate-700">|</span>

              {/* Live Weight Value */}
              <div className="text-slate-100 font-bold font-mono-num text-sm flex items-baseline gap-1">
                <span className="text-emerald-400">{reading.gross_weight_g.toFixed(2)}</span>
                <span className="text-[10px] text-slate-400">g</span>
              </div>

              {/* Quick Actions */}
              <div className="flex items-center gap-1 pl-1">
                <button
                  type="button"
                  onClick={() => tare()}
                  className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 hover:text-amber-200 text-[10px] font-bold border border-amber-900/40 transition-colors"
                  title="Capture Tare (T)"
                >
                  Tare
                </button>
                <button
                  type="button"
                  onClick={() => zero()}
                  className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[10px] font-bold border border-slate-700 transition-colors"
                  title="Zero Scale (Z)"
                >
                  Zero
                </button>
                {webSerialSupported && !usbConnected && (
                  <button
                    type="button"
                    onClick={() => void connectUsbScale()}
                    className="ml-1 px-2 py-0.5 rounded bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 text-[10px] font-bold border border-blue-500/40 transition-colors flex items-center gap-1"
                    title="Connect physical scale via USB/COM port in browser"
                  >
                    <Usb className="w-3 h-3" />
                    Pair USB
                  </button>
                )}
                {usbConnected && (
                  <button
                    type="button"
                    onClick={() => void disconnectUsbScale()}
                    className="ml-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-900/50 text-slate-400 hover:text-rose-300 text-[10px] font-bold border border-slate-700 transition-colors"
                    title="Disconnect browser USB scale"
                  >
                    Unplug
                  </button>
                )}
              </div>
            </>
          ) : webSerialSupported ? (
            <button
              type="button"
              onClick={() => void connectUsbScale()}
              className="px-2.5 py-0.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm shadow-blue-600/30"
              title="Select any COM / USB port to connect your physical scale"
            >
              <Usb className="w-3 h-3" />
              Connect USB Scale
            </button>
          ) : (
            <Link to="/scales" className="text-blue-400 hover:text-blue-300 text-[11px] underline">
              Configure Scale Port
            </Link>
          )}
        </div>

        {/* User Signout */}
        <button
          onClick={logout}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-400 hover:text-rose-400 hover:bg-slate-800/80 rounded-xl border border-transparent hover:border-slate-800 transition-all"
          title="Sign out of workstation"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Logout</span>
        </button>
      </div>
    </header>
  );
};
