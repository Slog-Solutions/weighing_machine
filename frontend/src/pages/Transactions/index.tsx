import React, { useState, useEffect } from 'react';
import { History, Filter, Download, ArrowDownRight, ArrowUpRight, SlidersHorizontal } from 'lucide-react';
import { inventoryApi } from '../../services/api';
import { InventoryTransaction } from '../../types';

export const TransactionsPage: React.FC = () => {
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [filterType, setFilterType] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);

  const fetchTransactions = async () => {
    try {
      setLoading(true);
      const data = await inventoryApi.getTransactions({
        transaction_type: filterType || undefined,
      });
      setTransactions(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTransactions();
  }, [filterType]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <History className="w-6 h-6 text-blue-500" />
            Permanent Transaction Ledger
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Complete, immutable audit trail of all weight-based and manual stock movements
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-500 shrink-0" />
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-blue-500"
            >
              <option value="">All Movement Types</option>
              <option value="INWARD">INWARD Receipts</option>
              <option value="OUTWARD">OUTWARD Issues</option>
              <option value="VERIFICATION">VERIFICATION Cycle Counts</option>
              <option value="ADJUSTMENT">ADJUSTMENTS</option>
              <option value="TRANSFER_IN">TRANSFER IN</option>
              <option value="TRANSFER_OUT">TRANSFER OUT</option>
            </select>
          </div>

          <a
            href={`/api/v1/reports/export/transactions.csv${filterType ? `?transaction_type=${filterType}` : ''}`}
            download="transaction_ledger.csv"
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
          >
            <Download className="w-3.5 h-3.5 text-blue-400" />
            <span>Export CSV</span>
          </a>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3.5 px-4">Txn Number</th>
                <th className="py-3.5 px-4">Date & Time</th>
                <th className="py-3.5 px-4 font-sans">Product</th>
                <th className="py-3.5 px-4 text-center">Type</th>
                <th className="py-3.5 px-4 text-right">Pieces</th>
                <th className="py-3.5 px-4 text-right">Net Weight</th>
                <th className="py-3.5 px-4 text-right">APW</th>
                <th className="py-3.5 px-4">Bin Location</th>
                <th className="py-3.5 px-4 font-sans">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-500 font-sans">
                    No transactions match the selected filter.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-850/40 transition-colors">
                    <td className="py-3.5 px-4 text-blue-400 font-bold">{tx.transaction_number}</td>
                    <td className="py-3.5 px-4 text-slate-400">
                      {new Date(tx.created_at).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 font-sans font-medium text-white">
                      {tx.product_name} <span className="text-slate-500 font-mono text-[10px]">({tx.product_sku})</span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          tx.transaction_type === 'INWARD'
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                            : tx.transaction_type === 'OUTWARD'
                            ? 'bg-amber-950 text-amber-400 border border-amber-800'
                            : tx.transaction_type === 'VERIFICATION'
                            ? 'bg-cyan-950 text-cyan-400 border border-cyan-800'
                            : 'bg-purple-950 text-purple-400 border border-purple-800'
                        }`}
                      >
                        {tx.transaction_type}
                      </span>
                    </td>
                    <td
                      className={`py-3.5 px-4 text-right font-bold text-sm ${
                        tx.quantity_delta > 0 ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {tx.quantity_delta > 0 ? `+${tx.quantity_delta.toLocaleString()}` : tx.quantity_delta.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right text-slate-300">
                      {tx.net_weight_g ? `${tx.net_weight_g.toFixed(2)} g` : '-'}
                    </td>
                    <td className="py-3.5 px-4 text-right text-slate-400">
                      {tx.average_piece_weight_g ? `${tx.average_piece_weight_g.toFixed(3)} g` : '-'}
                    </td>
                    <td className="py-3.5 px-4 text-slate-400">{tx.location_code || 'General'}</td>
                    <td className="py-3.5 px-4 text-slate-400 font-sans max-w-xs truncate">
                      {tx.notes || tx.supplier_reference || '-'}
                    </td>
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
