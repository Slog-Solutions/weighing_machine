import React, { useState, useEffect } from 'react';
import {
  Package,
  Plus,
  Search,
  Filter,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  X,
  Compass,
  Tag,
  Upload,
  FileSpreadsheet,
  Download,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { productApi } from '../../services/api';
import { Category, Product } from '../../types';
import { PrintableLabelModal } from '../../components/Barcode/PrintableLabelModal';

export const ProductsPage: React.FC = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState<string>('');
  const [selectedCat, setSelectedCat] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);

  // Modal State
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [labelProduct, setLabelProduct] = useState<Product | null>(null);

  // Bulk CSV Import State
  const [importModalOpen, setImportModalOpen] = useState<boolean>(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importLoading, setImportLoading] = useState<boolean>(false);
  const [importSummary, setImportSummary] = useState<{
    imported_count: number;
    updated_count: number;
    skipped_count: number;
    errors: string[];
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // Form Fields
  const [sku, setSku] = useState<string>('');
  const [name, setName] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [unit, setUnit] = useState<string>('Pieces');
  const [minStock, setMinStock] = useState<number>(50);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchProducts = async () => {
    try {
      setLoading(true);
      const [prods, cats] = await Promise.all([
        productApi.getProducts({
          search: search || undefined,
          category_id: selectedCat ? Number(selectedCat) : undefined,
        }),
        productApi.getCategories(),
      ]);
      setProducts(prods);
      setCategories(cats);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, [search, selectedCat]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setSku('');
    setName('');
    setDescription('');
    setCategoryId(categories.length > 0 ? categories[0].id : '');
    setUnit('Pieces');
    setMinStock(50);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setSku(p.sku);
    setName(p.name);
    setDescription(p.description || '');
    setCategoryId(p.category_id || '');
    setUnit(p.unit);
    setMinStock(p.minimum_stock);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!sku.trim() || !name.trim()) {
      setFormError('SKU and Name are mandatory');
      return;
    }

    try {
      if (editingProduct) {
        await productApi.updateProduct(editingProduct.id, {
          sku: sku.trim(),
          name: name.trim(),
          description,
          category_id: categoryId ? Number(categoryId) : undefined,
          unit,
          minimum_stock: minStock,
        });
      } else {
        await productApi.createProduct({
          sku: sku.trim(),
          name: name.trim(),
          description,
          category_id: categoryId ? Number(categoryId) : undefined,
          unit,
          minimum_stock: minStock,
          is_active: true,
        });
      }
      setModalOpen(false);
      fetchProducts();
    } catch (err: any) {
      setFormError(err.response?.data?.detail || err.message || 'Error saving product');
    }
  };

  const handleDeactivate = async (id: number) => {
    if (!window.confirm('Are you sure you want to deactivate this product?')) return;
    try {
      await productApi.deactivateProduct(id);
      fetchProducts();
    } catch (e: any) {
      alert(e.response?.data?.detail || 'Failed to deactivate');
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) {
      setImportError('Please select a .csv file to upload');
      return;
    }
    try {
      setImportLoading(true);
      setImportError(null);
      const summary = await productApi.importCsv(importFile);
      setImportSummary(summary);
      fetchProducts();
    } catch (err: any) {
      setImportError(err.response?.data?.detail || 'Failed to import CSV file');
    } finally {
      setImportLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Package className="w-6 h-6 text-blue-500" />
            Component Products
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage small physical parts, stock minimums, and calibrated weight profiles
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              setImportModalOpen(true);
              setImportSummary(null);
              setImportError(null);
              setImportFile(null);
            }}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
          >
            <Upload className="w-4 h-4 text-blue-400" />
            <span>Import CSV</span>
          </button>

          <button
            onClick={openCreateModal}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Product
          </button>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div className="flex flex-col md:flex-row gap-4 items-center justify-between bg-slate-900 border border-slate-800 p-4 rounded-xl">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-3 pointer-events-none" />
          <input
            type="text"
            placeholder="Search by product name or SKU..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-blue-500 font-mono"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <Filter className="w-4 h-4 text-slate-500 shrink-0" />
          <select
            value={selectedCat}
            onChange={(e) => setSelectedCat(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-blue-500 w-full md:w-48"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Products Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Product Name</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Unit</th>
                <th className="py-3 px-4 text-right">Calibrated APW</th>
                <th className="py-3 px-4 text-right">Min Stock</th>
                <th className="py-3 px-4 text-right">On Hand</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {products.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-500 font-sans">
                    No products found matching your filter criteria.
                  </td>
                </tr>
              ) : (
                products.map((p) => {
                  const apw = p.active_weight_profile?.average_piece_weight_g;
                  const isLow = p.total_stock_on_hand <= p.minimum_stock;
                  return (
                    <tr key={p.id} className="hover:bg-slate-850/40 transition-colors">
                      <td className="py-3 px-4 text-blue-400 font-bold">{p.sku}</td>
                      <td className="py-3 px-4 font-sans font-medium text-white">{p.name}</td>
                      <td className="py-3 px-4 text-slate-400 font-sans">{p.category?.name || '-'}</td>
                      <td className="py-3 px-4 text-slate-400">{p.unit}</td>
                      <td className="py-3 px-4 text-right">
                        {apw ? (
                          <span className="text-emerald-400 font-bold">{apw.toFixed(4)} g</span>
                        ) : (
                          <Link
                            to="/calibration"
                            className="text-[10px] text-amber-400 hover:text-amber-300 underline font-sans"
                          >
                            Calibrate APW
                          </Link>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right text-slate-400">{p.minimum_stock}</td>
                      <td
                        className={`py-3 px-4 text-right font-bold ${
                          isLow ? 'text-amber-400' : 'text-slate-100'
                        }`}
                      >
                        {p.total_stock_on_hand.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {p.is_active ? (
                          <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-950 text-emerald-400 border border-emerald-800">
                            Active
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[10px] bg-slate-800 text-slate-400">
                            Inactive
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => setLabelProduct(p)}
                            className="p-1 hover:text-emerald-400 transition-colors"
                            title="Print Barcode Tag"
                          >
                            <Tag className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => openEditModal(p)}
                            className="p-1 hover:text-blue-400 transition-colors"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeactivate(p.id)}
                            className="p-1 hover:text-rose-400 transition-colors"
                            title="Deactivate"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <h3 className="font-bold text-base text-white">
                {editingProduct ? 'Edit Product' : 'Add New Component Product'}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 mb-4 rounded-lg bg-rose-950 border border-rose-800 text-rose-200 text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-400 block mb-1">
                  SKU (Unique Part Number)
                </label>
                <input
                  type="text"
                  placeholder="e.g. M3-10MM-BLK"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 font-mono"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-400 block mb-1">Product Name</label>
                <input
                  type="text"
                  placeholder="e.g. M3 Screw 10mm Black Oxide"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-400 block mb-1">Category</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="">Unassigned</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-400 block mb-1">Unit of Measure</label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="Pieces">Pieces</option>
                    <option value="Sets">Sets</option>
                    <option value="Packets">Packets</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-400 block mb-1">
                  Minimum Stock Threshold (Reorder Alert)
                </label>
                <input
                  type="number"
                  min={0}
                  value={minStock}
                  onChange={(e) => setMinStock(Math.max(0, parseInt(e.target.value) || 0))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 font-mono"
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
                  {editingProduct ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Bulk CSV Catalog Import Modal */}
      {importModalOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="w-5 h-5 text-blue-500" />
                <h3 className="font-bold text-base text-white">Bulk Import Component Catalog</h3>
              </div>
              <button
                onClick={() => setImportModalOpen(false)}
                className="text-slate-400 hover:text-white transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Upload a comma-separated values (<span className="font-mono text-slate-200">.csv</span>) file to bulk
              import parts, auto-assign categories, register initial calibrated APWs, and set starting warehouse stock balances.
            </p>

            <div className="flex items-center justify-between p-3 bg-slate-950 rounded-xl border border-slate-850 text-xs">
              <span className="text-slate-400">Need the correct column format?</span>
              <a
                href={productApi.getImportTemplateUrl()}
                download="products_import_template.csv"
                className="flex items-center gap-1.5 text-blue-400 hover:text-blue-300 font-semibold"
              >
                <Download className="w-3.5 h-3.5" /> Download Template (.csv)
              </a>
            </div>

            {importError && (
              <div className="p-3 rounded-lg bg-rose-950/70 border border-rose-800 text-rose-200 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{importError}</span>
              </div>
            )}

            {importSummary && (
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs font-mono">
                <div className="text-emerald-400 font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  Import Processing Completed
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                  <div className="bg-slate-900 p-2 rounded border border-slate-800">
                    <span className="text-slate-400 block text-[10px]">Created</span>
                    <span className="text-emerald-400 font-bold text-sm">{importSummary.imported_count}</span>
                  </div>
                  <div className="bg-slate-900 p-2 rounded border border-slate-800">
                    <span className="text-slate-400 block text-[10px]">Updated</span>
                    <span className="text-blue-400 font-bold text-sm">{importSummary.updated_count}</span>
                  </div>
                  <div className="bg-slate-900 p-2 rounded border border-slate-800">
                    <span className="text-slate-400 block text-[10px]">Skipped</span>
                    <span className="text-slate-400 font-bold text-sm">{importSummary.skipped_count}</span>
                  </div>
                </div>
                {importSummary.errors.length > 0 && (
                  <div className="mt-2 text-rose-400 text-[11px] max-h-24 overflow-y-auto space-y-1">
                    {importSummary.errors.map((err, idx) => (
                      <div key={idx}>• {err}</div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleImportCsv} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Select CSV File
                </label>
                <input
                  type="file"
                  accept=".csv"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    setImportFile(file);
                    setImportError(null);
                  }}
                  className="w-full text-xs text-slate-400 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-600 file:text-white hover:file:bg-blue-500 file:cursor-pointer bg-slate-950 p-2 rounded-xl border border-slate-800"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
                >
                  {importSummary ? 'Close' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={importLoading || !importFile}
                  className="flex items-center gap-2 px-5 py-2 text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white rounded-lg shadow-lg shadow-blue-600/20 disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {importLoading ? 'Processing...' : 'Start Import'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Barcode Label Modal */}
      <PrintableLabelModal
        isOpen={!!labelProduct}
        onClose={() => setLabelProduct(null)}
        product={labelProduct || undefined}
      />
    </div>
  );
};
