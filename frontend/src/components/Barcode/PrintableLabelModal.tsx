import React, { useState } from 'react';
import { X, Printer, Tag, Check } from 'lucide-react';
import { Barcode } from '../../utils/barcode';
import { Product, StorageLocation } from '../../types';

interface PrintableLabelModalProps {
  isOpen: boolean;
  onClose: () => void;
  product?: Product;
  location?: StorageLocation;
  customLabel?: {
    title: string;
    barcodeValue: string;
    unit?: string;
    metaLeftTitle?: string;
    metaLeft?: string;
    metaRightTitle?: string;
    metaRight?: string;
  };
}

export const PrintableLabelModal: React.FC<PrintableLabelModalProps> = ({
  isOpen,
  onClose,
  product,
  location,
  customLabel,
}) => {
  const [labelSize, setLabelSize] = useState<'compact' | 'standard' | 'large'>('standard');

  if (!isOpen || (!product && !location && !customLabel)) return null;

  const handlePrint = () => {
    window.print();
  };

  const barcodeValue = product
    ? product.sku
    : location
    ? (location.location_code || (location as any).code)
    : customLabel
    ? customLabel.barcodeValue
    : 'UNKNOWN';
  const title = product
    ? product.name
    : location
    ? `Bin ${location.location_code || (location as any).code}`
    : customLabel
    ? customLabel.title
    : 'Label';

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      {/* On print, this style makes sure only the label container is visible */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-label-area, #printable-label-area * {
            visibility: visible;
          }
          #printable-label-area {
            position: fixed;
            left: 0;
            top: 0;
            margin: 0;
            padding: 10px;
            background: white !important;
            color: black !important;
            box-shadow: none !important;
            border: 1px solid black !important;
          }
        }
      `}</style>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-6">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <Tag className="w-5 h-5 text-blue-500" />
            <h2 className="text-lg font-bold text-white">Print Barcode Tag</h2>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Size Selection */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider mr-2">
            Label Format:
          </span>
          {(['compact', 'standard', 'large'] as const).map((size) => (
            <button
              key={size}
              onClick={() => setLabelSize(size)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition ${
                labelSize === size
                  ? 'bg-blue-600 text-white font-semibold'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {size === 'compact' ? '50x25mm Bin' : size === 'standard' ? '70x36mm Standard' : '100x50mm Box'}
            </button>
          ))}
        </div>

        {/* Live Visual Label Preview Box (rendered in white for true thermal label preview) */}
        <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 flex justify-center">
          <div
            id="printable-label-area"
            className={`bg-white text-black p-4 rounded border-2 border-dashed border-slate-400 flex flex-col justify-between shadow-md transition-all ${
              labelSize === 'compact'
                ? 'w-72 min-h-36'
                : labelSize === 'standard'
                ? 'w-80 min-h-48'
                : 'w-96 min-h-56'
            }`}
          >
            {/* Label Header */}
            <div className="border-b border-black pb-1.5 flex justify-between items-start">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-slate-700 font-bold">
                  SMARTSCALE INVENTORY
                </div>
                <div className="text-sm font-black line-clamp-1 leading-tight tracking-tight">
                  {title}
                </div>
              </div>
              <div className="text-right">
                <span className="text-[9px] font-mono font-bold bg-black text-white px-1.5 py-0.5 rounded">
                  {product ? product.unit.toUpperCase() : location ? 'BIN' : customLabel?.unit?.toUpperCase() || 'KIT'}
                </span>
              </div>
            </div>

            {/* Barcode Graphic */}
            <div className="my-2 flex justify-center">
              <Barcode
                value={barcodeValue}
                height={labelSize === 'compact' ? 36 : labelSize === 'standard' ? 48 : 60}
                narrowWidth={labelSize === 'compact' ? 1.5 : 2}
                showText={true}
              />
            </div>

            {/* Label Technical Metadata Footer */}
            <div className="border-t border-black pt-1.5 grid grid-cols-2 text-[10px] font-mono leading-tight">
              {product && (
                <>
                  <div>
                    <span className="text-slate-600 block">APW (Piece Weight):</span>
                    <span className="font-bold">
                      {product.active_weight_profile
                        ? `${product.active_weight_profile.average_piece_weight_g.toFixed(4)} g`
                        : 'Uncalibrated'}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-600 block">Category:</span>
                    <span className="font-bold">{product.category?.name || 'Standard'}</span>
                  </div>
                </>
              )}

              {location && (
                <>
                  <div>
                    <span className="text-slate-600 block">Location Code:</span>
                    <span className="font-bold">{location.location_code}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-600 block">Location Type:</span>
                    <span className="font-bold">{location.location_type || 'BIN'}</span>
                  </div>
                </>
              )}

              {customLabel && (
                <>
                  <div>
                    <span className="text-slate-600 block">{customLabel.metaLeftTitle || 'Assembly'}:</span>
                    <span className="font-bold">{customLabel.metaLeft || 'BOM Unit'}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-600 block">{customLabel.metaRightTitle || 'Spec'}:</span>
                    <span className="font-bold">{customLabel.metaRight || 'Weight-Verified'}</span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-slate-400">
            Works with standard Brother, Dymo, Zebra, and laser sheet printers.
          </span>
          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold text-slate-400 hover:text-slate-200 transition"
            >
              Cancel
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white px-5 py-2 rounded-lg text-sm font-semibold transition shadow-md shadow-blue-600/20"
            >
              <Printer className="w-4 h-4" /> Print Label
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
