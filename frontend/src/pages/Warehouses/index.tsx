import React, { useState, useEffect } from 'react';
import { Building2, Plus, MapPin, X, Tag } from 'lucide-react';
import { warehouseApi } from '../../services/api';
import { Warehouse, StorageLocation } from '../../types';
import { PrintableLabelModal } from '../../components/Barcode/PrintableLabelModal';

export const WarehousesPage: React.FC = () => {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [locations, setLocations] = useState<StorageLocation[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // New Location Modal
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [labelLocation, setLabelLocation] = useState<StorageLocation | null>(null);
  const [selectedWhId, setSelectedWhId] = useState<number | ''>('');
  const [locCode, setLocCode] = useState<string>('');
  const [locType, setLocType] = useState<string>('BIN');
  const [desc, setDesc] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [whs, locs] = await Promise.all([
        warehouseApi.getWarehouses(),
        warehouseApi.getLocations(),
      ]);
      setWarehouses(whs);
      setLocations(locs);
      if (whs.length > 0) setSelectedWhId(whs[0].id);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWhId || !locCode.trim()) {
      setError('Warehouse and Location Code are required');
      return;
    }

    try {
      await warehouseApi.createLocation({
        warehouse_id: Number(selectedWhId),
        location_code: locCode.trim().toUpperCase(),
        location_type: locType,
        description: desc,
        is_active: true,
      });
      setModalOpen(false);
      setLocCode('');
      setDesc('');
      fetchData();
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to create storage location');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Building2 className="w-6 h-6 text-blue-500" />
            Warehouses & Storage Hierarchy
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Configure storage hierarchy: Warehouse → Zone → Rack → Shelf → Bin
          </p>
        </div>

        <button
          onClick={() => {
            setError(null);
            setModalOpen(true);
          }}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/20 transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Storage Bin
        </button>
      </div>

      {/* Warehouse Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {warehouses.map((wh) => (
          <div key={wh.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-8 h-8 rounded-lg bg-blue-600/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
                <Building2 className="w-4 h-4" />
              </div>
              <h3 className="font-bold text-white text-base">{wh.name}</h3>
            </div>
            <p className="text-xs text-slate-400 font-sans">{wh.address || 'Central Facility'}</p>
            <div className="mt-4 pt-3 border-t border-slate-800 flex justify-between items-center text-xs font-mono text-slate-500">
              <span>Locations:</span>
              <span className="text-white font-bold">
                {locations.filter((l) => l.warehouse_id === wh.id).length} bins
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Locations Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex justify-between items-center">
          <h3 className="text-sm font-semibold text-slate-300">All Configured Storage Locations</h3>
          <span className="text-xs text-slate-500 font-mono">{locations.length} total bins</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Location Code</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 font-sans">Description</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {locations.map((loc) => (
                <tr key={loc.id} className="hover:bg-slate-850/40 transition-colors">
                  <td className="py-3 px-4 text-blue-400 font-bold flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-500" />
                    {loc.location_code}
                  </td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300 border border-slate-700">
                      {loc.location_type}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-400 font-sans">{loc.description || '-'}</td>
                  <td className="py-3 px-4 text-center">
                    <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-950 text-emerald-400 border border-emerald-800">
                      Active
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      onClick={() => setLabelLocation(loc)}
                      className="p-1 text-slate-400 hover:text-emerald-400 transition-colors"
                      title="Print Storage Bin Tag"
                    >
                      <Tag className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Location Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-sm w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <h3 className="font-bold text-base text-white">Add Storage Location</h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="p-3 mb-4 rounded-lg bg-rose-950 border border-rose-800 text-rose-200 text-xs">
                {error}
              </div>
            )}

            <form onSubmit={handleCreateLocation} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-400 block mb-1">Warehouse</label>
                <select
                  value={selectedWhId}
                  onChange={(e) => setSelectedWhId(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-400 block mb-1">
                  Location Code (e.g. WH1-RACK02-BIN14)
                </label>
                <input
                  type="text"
                  placeholder="WH1-RACK01-BIN05"
                  value={locCode}
                  onChange={(e) => setLocCode(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 font-mono uppercase"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-400 block mb-1">Type</label>
                <select
                  value={locType}
                  onChange={(e) => setLocType(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100"
                >
                  <option value="BIN">Bin</option>
                  <option value="SHELF">Shelf</option>
                  <option value="RACK">Rack</option>
                  <option value="ZONE">Zone</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-400 block mb-1">Description (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Row 4, Level 2 small fasteners bin"
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white rounded-lg shadow-lg shadow-blue-600/20"
                >
                  Save Location
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Printable Barcode Label Modal */}
      <PrintableLabelModal
        isOpen={!!labelLocation}
        onClose={() => setLabelLocation(null)}
        location={labelLocation || undefined}
      />
    </div>
  );
};
