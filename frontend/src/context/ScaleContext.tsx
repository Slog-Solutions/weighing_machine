import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { NormalizedReading } from '../types';
import { scaleApi } from '../services/api';
import {
  formatPortLabel,
  getSerialApi,
  isWebSerialSupported,
  parseScaleLine,
  SoftwareStabilityDetector,
  WebSerialPort,
} from '../utils/webSerialScale';

export type ScaleConnectionSource = 'WEB_SERIAL' | 'BACKEND_WS' | 'DISCONNECTED';

interface ScaleContextValue {
  reading: NormalizedReading;
  connected: boolean;
  error: string | null;
  connectionSource: ScaleConnectionSource;
  webSerialSupported: boolean;
  usbPortLabel: string | null;
  usbConnected: boolean;
  connectUsbScale: (baudRate?: number) => Promise<boolean>;
  disconnectUsbScale: () => Promise<void>;
  tare: (tareG?: number) => Promise<void>;
  zero: () => Promise<void>;
}

const DEFAULT_READING: NormalizedReading = {
  device_id: 1,
  weight_g: 0.0,
  gross_weight_g: 0.0,
  tare_weight_g: 0.0,
  net_weight_g: 0.0,
  unit: 'g',
  stable: false,
  status: 'CONNECTING',
  received_at: new Date().toISOString(),
  reading_id: '',
  is_stale: true,
};

const ScaleContext = createContext<ScaleContextValue | null>(null);

const DEVICE_ID = 1;
const BAUD_STORAGE_KEY = 'smartscale_usb_baudrate';

export const ScaleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [reading, setReading] = useState<NormalizedReading>(DEFAULT_READING);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [usbConnected, setUsbConnected] = useState<boolean>(false);
  const [usbPortLabel, setUsbPortLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const webSerialSupported = isWebSerialSupported();

  // Refs for WebSocket & Web Serial lifecycle
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const serialPortRef = useRef<WebSerialPort | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const readingActiveRef = useRef<boolean>(false);
  const usbConnectedRef = useRef<boolean>(false);
  const usbTareRef = useRef<number>(0);
  const latestUsbReadingRef = useRef<NormalizedReading | null>(null);
  const stabilityRef = useRef<SoftwareStabilityDetector>(new SoftwareStabilityDetector(0.5, 900, 2));
  const lastSyncTimeRef = useRef<number>(0);
  const lastSyncedWeightRef = useRef<number>(-999999);

  // Sync a browser Web Serial reading up to the backend (so Weighing/Calibration/Kitting APIs receive it)
  const syncReadingToBackend = useCallback((r: NormalizedReading, force: boolean = false) => {
    const now = Date.now();
    const weightChanged = Math.abs(r.gross_weight_g - lastSyncedWeightRef.current) >= 0.05;
    const elapsed = now - lastSyncTimeRef.current;

    // Throttle to ~8 Hz on active change, or 1.5s heartbeat
    if (!force && !weightChanged && elapsed < 1500) return;
    if (!force && weightChanged && elapsed < 120) return;

    lastSyncTimeRef.current = now;
    lastSyncedWeightRef.current = r.gross_weight_g;

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'client_reading', reading: r }));
        return;
      } catch {
        // Fallback to HTTP below
      }
    }

    // Fallback HTTP push if WebSocket is unavailable
    scaleApi.pushReading(DEVICE_ID, r).catch(() => {});
  }, []);

  // Backend WebSocket connection
  const connectWebSocket = useCallback(() => {
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }

    let wsUrl: string;
    const envWsUrl = import.meta.env.VITE_WS_URL;
    const envApiUrl = import.meta.env.VITE_API_URL;

    if (envWsUrl) {
      const cleanWs = envWsUrl.replace(/\/+$/, '');
      wsUrl = `${cleanWs}/api/v1/scales/${DEVICE_ID}/stream`;
    } else if (envApiUrl) {
      const cleanApi = envApiUrl.replace(/\/+$/, '').replace(/^http/, 'ws');
      wsUrl = `${cleanApi}/api/v1/scales/${DEVICE_ID}/stream`;
    } else {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      wsUrl = `${protocol}//${window.location.host}/api/v1/scales/${DEVICE_ID}/stream`;
    }

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setError(null);
        // Immediately push current USB reading if browser Web Serial is already active
        if (usbConnectedRef.current && latestUsbReadingRef.current) {
          syncReadingToBackend(latestUsbReadingRef.current, true);
        }
      };

      ws.onmessage = (event) => {
        // If browser Web Serial is active, local USB readings take priority over backend Mock/Serial
        if (usbConnectedRef.current) return;
        try {
          const data: NormalizedReading = JSON.parse(event.data);
          setReading(data);
        } catch (e) {
          console.error('Failed to parse WebSocket message:', e);
        }
      };

      ws.onerror = () => {
        if (!usbConnectedRef.current) {
          setError('WebSocket scale connection error');
        }
        setWsConnected(false);
      };

      ws.onclose = () => {
        setWsConnected(false);
        reconnectTimerRef.current = window.setTimeout(() => {
          connectWebSocket();
        }, 2500);
      };
    } catch {
      setWsConnected(false);
    }
  }, [syncReadingToBackend]);

  // Safely close an open Web Serial port
  const closeCurrentPort = useCallback(async (notifyBackend: boolean = true) => {
    readingActiveRef.current = false;
    usbConnectedRef.current = false;
    setUsbConnected(false);
    setUsbPortLabel(null);
    latestUsbReadingRef.current = null;
    stabilityRef.current.reset();

    if (readerRef.current) {
      try {
        await readerRef.current.cancel();
      } catch {
        // ignore cancel error
      }
      try {
        readerRef.current.releaseLock();
      } catch {
        // ignore release error
      }
      readerRef.current = null;
    }

    if (serialPortRef.current) {
      try {
        await serialPortRef.current.close();
      } catch {
        // ignore close error
      }
      serialPortRef.current = null;
    }

    if (notifyBackend && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'client_disconnect' }));
      } catch {
        // ignore
      }
    }
  }, []);

  // Open and continuously read from a Web Serial port
  const openAndStreamPort = useCallback(
    async (port: WebSerialPort, baudRate?: number): Promise<boolean> => {
      const targetBaud = baudRate || Number(localStorage.getItem(BAUD_STORAGE_KEY)) || 9600;

      // Avoid double opening the exact same active port
      if (serialPortRef.current === port && usbConnectedRef.current) {
        return true;
      }

      await closeCurrentPort(false);

      try {
        await port.open({
          baudRate: targetBaud,
          dataBits: 8,
          stopBits: 1,
          parity: 'none',
          flowControl: 'none',
        });
      } catch (err: any) {
        // Port might already be open from a hot reload or in use by another app
        if (!String(err?.message || '').toLowerCase().includes('already open')) {
          console.warn('Could not open Web Serial port:', err);
          setError(`Could not open serial port (${err?.message || 'Port busy'})`);
          return false;
        }
      }

      if (!port.readable) {
        setError('Selected serial port is not readable');
        return false;
      }

      localStorage.setItem(BAUD_STORAGE_KEY, String(targetBaud));
      serialPortRef.current = port;
      readingActiveRef.current = true;
      usbConnectedRef.current = true;
      setUsbConnected(true);
      setUsbPortLabel(formatPortLabel(port));
      setError(null);

      // Start background reader loop
      const decoder = new TextDecoder('ascii');
      let buffer = '';

      const readLoop = async () => {
        while (readingActiveRef.current && port.readable) {
          const reader = port.readable.getReader();
          readerRef.current = reader;
          try {
            while (readingActiveRef.current) {
              const { value, done } = await reader.read();
              if (done) break;
              if (!value) continue;

              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split(/\r\n|\n|\r/);
              buffer = lines.pop() ?? '';

              for (const line of lines) {
                const parsed = parseScaleLine(line, DEVICE_ID, usbTareRef.current);
                if (parsed) {
                  const isSoftwareStable = stabilityRef.current.addReading(parsed.gross_weight_g);
                  if (!parsed.stable && isSoftwareStable && parsed.status === 'CONNECTED') {
                    parsed.stable = true;
                  }
                  latestUsbReadingRef.current = parsed;
                  setReading(parsed);
                  syncReadingToBackend(parsed, false);
                }
              }
            }
          } catch (readErr) {
            if (readingActiveRef.current) {
              console.warn('Web Serial read disconnected:', readErr);
            }
            break;
          } finally {
            try {
              reader.releaseLock();
            } catch {
              // ignore
            }
            if (readerRef.current === reader) {
              readerRef.current = null;
            }
          }
        }

        // Clean up if loop exited unexpectedly
        if (readingActiveRef.current) {
          await closeCurrentPort(true);
        }
      };

      void readLoop();
      return true;
    },
    [closeCurrentPort, syncReadingToBackend]
  );

  // Prompt user to pick ANY COM port (COM3, COM4, COM5...) once; Chrome remembers it for auto-connect!
  const connectUsbScale = useCallback(
    async (baudRate?: number): Promise<boolean> => {
      const serial = getSerialApi();
      if (!serial) {
        setError('Web Serial is only supported in Chrome or Edge browsers.');
        return false;
      }

      try {
        const port = await serial.requestPort();
        return await openAndStreamPort(port, baudRate);
      } catch (err: any) {
        if (err?.name !== 'NotFoundError') {
          setError(err?.message || 'Failed to select serial port');
        }
        return false;
      }
    },
    [openAndStreamPort]
  );

  const disconnectUsbScale = useCallback(async () => {
    await closeCurrentPort(true);
  }, [closeCurrentPort]);

  // Auto-connect to any previously authorized USB scale on mount + listen for hot-plug events
  useEffect(() => {
    connectWebSocket();

    const serial = getSerialApi();
    let mounted = true;

    const tryAutoConnect = async () => {
      if (!serial || !mounted || usbConnectedRef.current) return;
      try {
        const ports = await serial.getPorts();
        for (const port of ports) {
          if (!mounted || usbConnectedRef.current) break;
          const ok = await openAndStreamPort(port);
          if (ok) break;
        }
      } catch (err) {
        console.debug('Auto-connect serial check skipped:', err);
      }
    };

    void tryAutoConnect();

    const handleConnectEvent = (event: Event & { target?: WebSerialPort }) => {
      if (!mounted) return;
      const pluggedPort = event.target;
      if (pluggedPort && !usbConnectedRef.current) {
        void openAndStreamPort(pluggedPort);
      } else {
        void tryAutoConnect();
      }
    };

    const handleDisconnectEvent = (event: Event & { target?: WebSerialPort }) => {
      if (!mounted) return;
      if (event.target && event.target === serialPortRef.current) {
        void closeCurrentPort(true);
      }
    };

    if (serial) {
      serial.addEventListener('connect', handleConnectEvent);
      serial.addEventListener('disconnect', handleDisconnectEvent);
    }

    return () => {
      mounted = false;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
      if (serial) {
        serial.removeEventListener('connect', handleConnectEvent);
        serial.removeEventListener('disconnect', handleDisconnectEvent);
      }
      void closeCurrentPort(false);
    };
  }, [connectWebSocket, openAndStreamPort, closeCurrentPort]);

  const tare = useCallback(
    async (tareG?: number) => {
      if (usbConnectedRef.current) {
        const currentGross = latestUsbReadingRef.current?.gross_weight_g ?? 0;
        const newTare = Math.max(0, tareG !== undefined ? tareG : currentGross);
        usbTareRef.current = newTare;
        if (latestUsbReadingRef.current) {
          const updated: NormalizedReading = {
            ...latestUsbReadingRef.current,
            tare_weight_g: Math.round(newTare * 1000) / 1000,
            net_weight_g: Math.round(Math.max(0, latestUsbReadingRef.current.gross_weight_g - newTare) * 1000) / 1000,
          };
          latestUsbReadingRef.current = updated;
          setReading(updated);
          syncReadingToBackend(updated, true);
        }
      }
      try {
        await scaleApi.tare(DEVICE_ID, tareG);
      } catch (e) {
        console.error('Tare failed:', e);
      }
    },
    [syncReadingToBackend]
  );

  const zero = useCallback(async () => {
    if (usbConnectedRef.current && serialPortRef.current?.writable) {
      try {
        const writer = serialPortRef.current.writable.getWriter();
        await writer.write(new TextEncoder().encode('Z\r\n'));
        writer.releaseLock();
      } catch (e) {
        console.warn('Could not send Z command over Web Serial:', e);
      }
      usbTareRef.current = 0;
    }
    try {
      await scaleApi.zero(DEVICE_ID);
    } catch (e) {
      console.error('Zero failed:', e);
    }
  }, []);

  const connected = usbConnected || (wsConnected && reading.status === 'CONNECTED' && !reading.is_stale);
  const connectionSource: ScaleConnectionSource = usbConnected
    ? 'WEB_SERIAL'
    : wsConnected
    ? 'BACKEND_WS'
    : 'DISCONNECTED';

  return (
    <ScaleContext.Provider
      value={{
        reading,
        connected,
        error,
        connectionSource,
        webSerialSupported,
        usbPortLabel,
        usbConnected,
        connectUsbScale,
        disconnectUsbScale,
        tare,
        zero,
      }}
    >
      {children}
    </ScaleContext.Provider>
  );
};

export function useScaleContext(): ScaleContextValue {
  const ctx = useContext(ScaleContext);
  if (!ctx) {
    throw new Error('useScaleContext must be used inside a ScaleProvider');
  }
  return ctx;
}
