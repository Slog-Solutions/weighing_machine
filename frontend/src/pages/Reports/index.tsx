import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  Download,
  AlertTriangle,
  TrendingDown,
  Boxes,
  FileSpreadsheet,
} from 'lucide-react';
import { reportApi } from '../../services/api';
import { LowStockItem, StockReportItem, ConsumptionReportItem } from '../../types';

export const ReportsPage: React.FC = () => {
  const [stockReport, setStockReport] = useState<StockReportItem[]>([]);
  const [lowStockReport, setLowStockReport] = useState<LowStockItem[]>([]);
  const [consumptionReport, setConsumptionReport] = useState<ConsumptionReportItem[]>([]);
  const [activeTab, setActiveTab] = useState<'STOCK' | 'LOW_STOCK' | 'CONSUMPTION'>('STOCK');

  useEffect(() => {
    const fetchReports = async () => {
      try {
        const [stock, low, cons] = await Promise.all([
          reportApi.getStockReport(),
          reportApi.getLowStock(),
          reportApi.getConsumption(30),
        ]);
        setStockReport(stock);
        setLowStockReport(low);
        setConsumptionReport(cons);
      } catch (e) {
        console.error(e);
      }
    };
    fetchReports();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-blue-500" />
            Inventory & Consumption Reports
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Valuation, deficit warnings, historical consumption, and spreadsheet exports
          </p>
        </div>

        <a
          href={reportApi.getExportStockUrl()}
          download="stock_report.csv"
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 shadow-md transition-all cursor-pointer"
        >
          <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
          Export Stock CSV
        </a>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-800 space-x-6 text-sm font-semibold">
        <button
          onClick={() => setActiveTab('STOCK')}
          className={`pb-3 transition-colors ${
            activeTab === 'STOCK'
              ? 'text-blue-400 border-b-2 border-blue-500 font-bold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Total Stock Valuation & Weight ({stockReport.length})
        </button>
        <button
          onClick={() => setActiveTab('LOW_STOCK')}
          className={`pb-3 transition-colors ${
            activeTab === 'LOW_STOCK'
              ? 'text-amber-400 border-b-2 border-amber-500 font-bold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Low Stock Deficit Warnings ({lowStockReport.length})
        </button>
        <button
          onClick={() => setActiveTab('CONSUMPTION')}
          className={`pb-3 transition-colors ${
            activeTab === 'CONSUMPTION'
              ? 'text-blue-400 border-b-2 border-blue-500 font-bold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          30-Day Movement Consumption ({consumptionReport.length})
        </button>
      </div>

      {/* Report Tables */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
        {activeTab === 'STOCK' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3.5 px-4">SKU</th>
                  <th className="py-3.5 px-4 font-sans">Product Name</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4 text-right">APW</th>
                  <th className="py-3.5 px-4 text-right">On Hand</th>
                  <th className="py-3.5 px-4 text-right">Est. Total Weight</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {stockReport.map((item) => (
                  <tr key={item.product_id} className="hover:bg-slate-850/40 transition-colors">
                    <td className="py-3.5 px-4 text-blue-400 font-bold">{item.sku}</td>
                    <td className="py-3.5 px-4 font-sans font-medium text-white">{item.name}</td>
                    <td className="py-3.5 px-4 text-slate-400 font-sans">{item.category_name || '-'}</td>
                    <td className="py-3.5 px-4 text-right text-slate-400">
                      {item.apw_g ? `${item.apw_g.toFixed(3)} g` : '-'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold text-slate-100">
                      {item.total_stock.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right text-slate-300 font-bold">
                      {item.estimated_total_weight_kg ? `${item.estimated_total_weight_kg.toFixed(3)} kg` : '-'}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-sans font-semibold ${
                          item.status === 'OUT_OF_STOCK'
                            ? 'bg-rose-950 text-rose-400 border border-rose-800'
                            : item.status === 'LOW_STOCK'
                            ? 'bg-amber-950 text-amber-400 border border-amber-800'
                            : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                        }`}
                      >
                        {item.status.replace('_', ' ')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'LOW_STOCK' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3.5 px-4">SKU</th>
                  <th className="py-3.5 px-4 font-sans">Product Name</th>
                  <th className="py-3.5 px-4 text-right">Current Stock</th>
                  <th className="py-3.5 px-4 text-right">Minimum Level</th>
                  <th className="py-3.5 px-4 text-right text-rose-400">Required Reorder Deficit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {lowStockReport.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500 font-sans">
                      All products currently meet or exceed minimum stock thresholds.
                    </td>
                  </tr>
                ) : (
                  lowStockReport.map((item) => (
                    <tr key={item.product_id} className="hover:bg-slate-850/40 transition-colors">
                      <td className="py-3.5 px-4 text-blue-400 font-bold">{item.sku}</td>
                      <td className="py-3.5 px-4 font-sans font-medium text-white">{item.name}</td>
                      <td className="py-3.5 px-4 text-right font-bold text-amber-400">{item.total_stock}</td>
                      <td className="py-3.5 px-4 text-right text-slate-400">{item.minimum_stock}</td>
                      <td className="py-3.5 px-4 text-right text-rose-400 font-bold">
                        +{item.deficit.toLocaleString()} pieces
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'CONSUMPTION' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3.5 px-4">SKU</th>
                  <th className="py-3.5 px-4 font-sans">Product Name</th>
                  <th className="py-3.5 px-4 text-right text-emerald-400">Total Received (Inward)</th>
                  <th className="py-3.5 px-4 text-right text-amber-400">Total Issued (Outward)</th>
                  <th className="py-3.5 px-4 text-right">Transactions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {consumptionReport.map((item) => (
                  <tr key={item.product_id} className="hover:bg-slate-850/40 transition-colors">
                    <td className="py-3.5 px-4 text-blue-400 font-bold">{item.sku}</td>
                    <td className="py-3.5 px-4 font-sans font-medium text-white">{item.name}</td>
                    <td className="py-3.5 px-4 text-right font-bold text-emerald-400">
                      +{item.total_received_pieces.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold text-amber-400">
                      -{item.total_issued_pieces.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right text-slate-400">{item.transaction_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
