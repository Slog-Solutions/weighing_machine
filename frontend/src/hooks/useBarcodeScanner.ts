import { useEffect, useRef } from 'react';

interface UseBarcodeScannerOptions {
  onScan: (barcode: string) => void;
  minChars?: number;
  maxIntervalMs?: number;
  enabled?: boolean;
}

/**
 * Universal USB/Bluetooth Barcode Scanner Keyboard-Wedge Hook.
 * Automatically buffers rapid keystrokes (< 50ms interval) from industrial barcode readers
 * and triggers `onScan(barcode)` when the trailing Enter key is received.
 */
export const useBarcodeScanner = ({
  onScan,
  minChars = 3,
  maxIntervalMs = 60,
  enabled = true,
}: UseBarcodeScannerOptions) => {
  const bufferRef = useRef<string[]>([]);
  const lastKeyTimeRef = useRef<number>(0);

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const now = performance.now();
      const timeDiff = now - lastKeyTimeRef.current;
      lastKeyTimeRef.current = now;

      // Enter key marks end of scan in standard barcode scanners
      if (e.key === 'Enter') {
        if (bufferRef.current.length >= minChars) {
          const scannedCode = bufferRef.current.join('').trim();
          bufferRef.current = [];
          if (scannedCode) {
            e.preventDefault();
            e.stopPropagation();
            onScan(scannedCode);
          }
        } else {
          bufferRef.current = [];
        }
        return;
      }

      // If elapsed time between keystrokes is too long, reset buffer (it's human typing)
      if (timeDiff > maxIntervalMs) {
        bufferRef.current = [];
      }

      // Only capture printable single characters
      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        bufferRef.current.push(e.key);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onScan, minChars, maxIntervalMs, enabled]);
};
