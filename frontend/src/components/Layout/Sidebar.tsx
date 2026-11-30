import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Scale,
  LayoutDashboard,
  Package,
  Boxes,
  Compass,
  Building2,
  Cpu,
  BarChart3,
  ShieldAlert,
  Users,
  PackageCheck,
  Truck,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';
import { useScaleStream } from '../../hooks/useScaleStream';

export const Sidebar: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [showMore, setShowMore] = useState<boolean>(false);
  const { reading, tare, zero, usbConnected, webSerialSupported, connectUsbScale } = useScaleStream(1);

  const isConnected = usbConnected || (reading.status === 'CONNECTED' && !reading.is_stale);

  // 5 Primary Daily Operations
  const primaryLinks = [
    { name: 'Count Pieces', href: '/weighing', icon: Scale, highlight: true, badge: 'LIVE' },
    { name: 'Dashboard', href: '/', icon: LayoutDashboard },
    { name: 'Inventory Stock', href: '/inventory', icon: Boxes },
    { name: 'Products Catalog', href: '/products', icon: Package },
    { name: 'Calibrate Weight', href: '/calibration', icon: Compass },
  ];

  // Secondary / Management Tools
  const moreTools = [
    { name: 'Warehouses & Bins', href: '/warehouses', icon: Building2 },
    { name: 'Purchase Orders', href: '/purchase-orders', icon: Truck },
    { name: 'Assembly Kits', href: '/kits', icon: PackageCheck },
    { name: 'Scale Hardware', href: '/scales', icon: Cpu },
    { name: 'Reports & Analytics', href: '/reports', icon: BarChart3 },
    { name: 'Audit Trail', href: '/audit-logs', icon: ShieldAlert, managerOnly: true },
    { name: 'User Management', href: '/users', icon: Users, adminOnly: true },
  ];

  return (
    <motion.aside
      animate={{ width: collapsed ? 80 : 250 }}
      transition={{ duration: 0.2, ease: 'easeInOut' }}
      className="bg-slate-900/95 backdrop-blur-xl border-r border-slate-800 flex flex-col shrink-0 min-h-screen z-20 relative select-none"
    >
      {/* Brand Header */}
      <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800 bg-slate-950/40">
        <NavLink to="/" className="flex items-center gap-3 overflow-hidden">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/20 shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <AnimatePresence>
            {!collapsed && (
              <motion.div
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="whitespace-nowrap"
              >
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-sm tracking-wide text-white">SmartScale</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-blue-950 text-blue-400 border border-blue-800 font-bold">
                    PRO
                  </span>
                </div>
                <span className="text-[10px] text-slate-400 font-mono tracking-wider">INVENTORY OS</span>
              </motion.div>
            )}
          </AnimatePresence>
        </NavLink>

        <button
          onClick={() => setCollapsed(!collapsed)}
          className="w-7 h-7 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors text-xs"
          title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Primary Navigation Links */}
      <div className="flex-1 py-4 px-2.5 space-y-1 overflow-y-auto">
        {!collapsed && (
          <div className="px-3 pb-1.5 text-[10px] font-bold text-slate-500 uppercase tracking-widest font-mono">
            Main Menu
          </div>
        )}

        {primaryLinks.map((item) => {
          const Icon = item.icon;
          const isActive = location.pathname === item.href;

          return (
            <NavLink
              key={item.name}
              to={item.href}
              title={collapsed ? item.name : undefined}
              className={`group relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                isActive
                  ? item.highlight
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-semibold shadow-lg shadow-blue-600/30'
                    : 'bg-slate-800 text-blue-400 font-semibold shadow-sm border border-slate-700/50'
                  : item.highlight
                  ? 'text-blue-400 bg-blue-950/40 hover:bg-blue-900/40 hover:text-white border border-blue-900/40'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              {!collapsed && <span className="flex-1 truncate">{item.name}</span>}

              {!collapsed && item.badge && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/40 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  {item.badge}
                </span>
              )}
            </NavLink>
          );
        })}

        {/* Collapsible Secondary Tools */}
        <div className="pt-3">
          {!collapsed ? (
            <button
              type="button"
              onClick={() => setShowMore(!showMore)}
              className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200 rounded-xl hover:bg-slate-800/40 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Sliders className="w-3.5 h-3.5 text-slate-500" />
                More Tools & Settings
              </span>
              {showMore ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          ) : (
            <div className="my-2 border-t border-slate-800" />
          )}

          <AnimatePresence>
            {(showMore || collapsed) && (
              <motion.div
                initial={!collapsed ? { height: 0, opacity: 0 } : undefined}
                animate={{ height: 'auto', opacity: 1 }}
                exit={!collapsed ? { height: 0, opacity: 0 } : undefined}
                className="space-y-1 overflow-hidden"
              >
                {moreTools
                  .filter((item) => {
                    if (item.adminOnly && user?.role !== 'ADMINISTRATOR') return false;
                    if (item.managerOnly && user?.role !== 'ADMINISTRATOR' && user?.role !== 'INVENTORY_MANAGER')
                      return false;
                    return true;
                  })
                  .map((item) => {
                    const Icon = item.icon;
                    const isActive = location.pathname === item.href;

                    return (
                      <NavLink
                        key={item.name}
                        to={item.href}
                        title={collapsed ? item.name : undefined}
                        className={`flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                          isActive
                            ? 'bg-slate-800 text-blue-400 font-bold'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        {!collapsed && <span className="truncate">{item.name}</span>}
                      </NavLink>
                    );
                  })}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Mini Scale Status Widget */}
      <div className="p-3 border-t border-slate-800 bg-slate-950/60">
        {!collapsed ? (
          <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'
                  }`}
                />
                <span className="font-mono text-[11px] font-bold text-slate-300">
                  {usbConnected ? 'USB SCALE LIVE' : isConnected ? 'SCALE 1 ONLINE' : 'SCALE OFFLINE'}
                </span>
              </div>
              {isConnected && (
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                    reading.stable ? 'bg-emerald-950 text-emerald-400' : 'bg-amber-950 text-amber-400'
                  }`}
                >
                  {reading.stable ? 'STABLE' : 'SETTLING'}
                </span>
              )}
            </div>

            {isConnected ? (
              <div className="flex items-baseline justify-between pt-1 border-t border-slate-800">
                <span className="text-[10px] text-slate-400 font-mono">Weight:</span>
                <span className="font-mono-num font-bold text-emerald-400 text-sm">
                  {reading.gross_weight_g.toFixed(2)} g
                </span>
              </div>
            ) : (
              webSerialSupported && (
                <button
                  type="button"
                  onClick={() => void connectUsbScale()}
                  className="w-full py-1.5 px-2 rounded-lg bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 font-semibold text-[10px] border border-blue-500/40 flex items-center justify-center gap-1 transition-colors"
                >
                  Auto-Connect USB Scale
                </button>
              )
            )}

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => tare()}
                disabled={!isConnected}
                className="py-1 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-[10px] border border-slate-700 flex items-center justify-center gap-1 transition-colors disabled:opacity-40"
              >
                <Scale className="w-3 h-3 text-amber-400" />
                Tare
              </button>
              <button
                type="button"
                onClick={() => zero()}
                disabled={!isConnected}
                className="py-1 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-[10px] border border-slate-700 flex items-center justify-center gap-1 transition-colors disabled:opacity-40"
              >
                <RotateCcw className="w-3 h-3 text-blue-400" />
                Zero
              </button>
            </div>
          </div>
        ) : (
          <div className="flex justify-center" title={isConnected ? `Scale: ${reading.gross_weight_g.toFixed(2)}g` : 'Offline'}>
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                isConnected ? 'bg-emerald-950 text-emerald-400 border border-emerald-700/50' : 'bg-slate-900 text-slate-500'
              }`}
            >
              <Scale className="w-4 h-4" />
            </div>
          </div>
        )}
      </div>

      {/* User Status Bar */}
      <div className="px-3 py-2.5 border-t border-slate-800 bg-slate-950/80 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-slate-800 to-slate-700 flex items-center justify-center text-slate-200 font-bold text-xs border border-slate-700 shrink-0">
          {user?.name ? user.name[0].toUpperCase() : 'U'}
        </div>
        {!collapsed && (
          <div className="overflow-hidden flex-1">
            <div className="text-xs font-semibold text-slate-200 truncate">{user?.name}</div>
            <div className="text-[10px] text-slate-400 font-mono capitalize">
              {user?.role?.toLowerCase().replace('_', ' ')}
            </div>
          </div>
        )}
      </div>
    </motion.aside>
  );
};
