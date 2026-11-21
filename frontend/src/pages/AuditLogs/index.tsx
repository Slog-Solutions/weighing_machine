import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  FileText,
  Search,
  Filter,
  ShieldAlert,
  Calendar,
  User as UserIcon,
  Clock,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { auditApi } from '../../services/api';
import { AuditLog } from '../../types';

export const AuditLogsPage: React.FC = () => {
  const [entityFilter, setEntityFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['audit-logs', entityFilter, actionFilter],
    queryFn: () =>
      auditApi.getLogs({
        entity_type: entityFilter || undefined,
        action: actionFilter || undefined,
      }),
  });

  const getActionBadge = (action: string) => {
    if (action.includes('CYCLE') || action.includes('VERIFICATION')) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-950/70 text-cyan-300 border border-cyan-800">
          {action}
        </span>
      );
    }
    if (action.includes('ADJUST')) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-950/70 text-amber-300 border border-amber-800">
          {action}
        </span>
      );
    }
    if (action.includes('DEACTIVATE') || action.includes('DELETE')) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-950/70 text-rose-300 border border-rose-800">
          {action}
        </span>
      );
    }
    if (action.includes('ACTIVATE') || action.includes('CALIBRATION')) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-950/70 text-emerald-300 border border-emerald-800">
          {action}
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-800 text-slate-300 border border-slate-700">
        {action}
      </span>
    );
  };

  const renderDiff = (oldJson?: string, newJson?: string) => {
    let oldParsed: any = null;
    let newParsed: any = null;
    try {
      if (oldJson) oldParsed = JSON.parse(oldJson);
      if (newJson) newParsed = JSON.parse(newJson);
    } catch {
      // ignore
    }

    if (!oldParsed && !newParsed) {
      return <span className="text-slate-500 text-xs italic">No attribute changes</span>;
    }

    return (
      <div className="space-y-1.5 text-xs font-mono">
        {oldParsed && (
          <div className="text-rose-400 bg-rose-950/40 px-2 py-1 rounded border border-rose-900/50">
            <span className="text-[10px] text-rose-500 uppercase tracking-widest font-bold block mb-0.5">
              Previous:
            </span>
            {JSON.stringify(oldParsed, null, 2)}
          </div>
        )}
        {newParsed && (
          <div className="text-emerald-400 bg-emerald-950/40 px-2 py-1 rounded border border-emerald-900/50">
            <span className="text-[10px] text-emerald-500 uppercase tracking-widest font-bold block mb-0.5">
              New:
            </span>
            {JSON.stringify(newParsed, null, 2)}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <ShieldAlert className="w-6 h-6 text-blue-500" /> System Audit Trail
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Permanent, tamper-evident log of administrative overrides, calibrations, and stock adjustments
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 bg-slate-900/60 p-4 rounded-xl border border-slate-800">
        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-blue-500 font-sans"
        >
          <option value="">All Entity Types</option>
          <option value="INVENTORY">Inventory Balances</option>
          <option value="CALIBRATION">Calibration Profiles</option>
          <option value="USER">User Accounts</option>
          <option value="PRODUCT">Products</option>
          <option value="SCALE">Scale Hardware</option>
        </select>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-blue-500 font-sans"
        >
          <option value="">All Actions</option>
          <option value="CYCLE_COUNT_VERIFICATION">Cycle Count Verification</option>
          <option value="STOCK_ADJUSTMENT">Stock Adjustment</option>
          <option value="ACTIVATE_CALIBRATION_PROFILE">Activate Calibration</option>
          <option value="CREATE_USER">Create User</option>
          <option value="UPDATE_USER">Update User</option>
          <option value="DEACTIVATE_USER">Deactivate User</option>
        </select>
      </div>

      {/* Audit Log Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-300">
            <thead className="bg-slate-950/60 text-slate-400 font-medium text-xs uppercase tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-6 py-4">Timestamp</th>
                <th className="px-6 py-4">Actor</th>
                <th className="px-6 py-4">Action</th>
                <th className="px-6 py-4">Entity</th>
                <th className="px-6 py-4">Values & Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-slate-500 font-mono text-xs">
                    Loading audit trail events...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-slate-500">
                    No audit log events found.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-850/40 transition-colors">
                    <td className="px-6 py-4 font-mono text-xs text-slate-400 whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-bold text-slate-300">
                          {log.user?.name ? log.user.name.charAt(0).toUpperCase() : 'S'}
                        </div>
                        <div>
                          <div className="font-semibold text-slate-200 text-xs">
                            {log.user?.name || 'System / Batch'}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {log.user?.role || 'SYSTEM'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">{getActionBadge(log.action)}</td>
                    <td className="px-6 py-4">
                      <div className="font-mono text-xs">
                        <span className="text-blue-400 font-bold">{log.entity_type}</span>
                        <span className="text-slate-500 block text-[10px]">ID: #{log.entity_id}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 max-w-md">{renderDiff(log.old_values, log.new_values)}</td>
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
