import { useEffect, useRef, useState, useCallback } from 'react';
import { NormalizedReading } from '../types';
import { scaleApi } from '../services/api';

export function useScaleStream(deviceId: number = 1) {
  const [reading, setReading] = useState<NormalizedReading>({
    device_id: deviceId,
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
  });

  const [connected, setConnected] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);

  const connect = useCallback(() => {
    let wsUrl: string;
    const envWsUrl = import.meta.env.VITE_WS_URL;
    const envApiUrl = import.meta.env.VITE_API_URL;

    if (envWsUrl) {
      const cleanWs = envWsUrl.replace(/\/+$/, '');
      wsUrl = `${cleanWs}/api/v1/scales/${deviceId}/stream`;
    } else if (envApiUrl) {
      const cleanApi = envApiUrl.replace(/\/+$/, '').replace(/^http/, 'ws');
      wsUrl = `${cleanApi}/api/v1/scales/${deviceId}/stream`;
    } else {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = window.location.host;
      wsUrl = `${protocol}//${host}/api/v1/scales/${deviceId}/stream`;
    }

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        setError(null);
      };

      ws.onmessage = (event) => {
        try {
          const data: NormalizedReading = JSON.parse(event.data);
          setReading(data);
        } catch (e) {
          console.error('Failed to parse WebSocket message:', e);
        }
      };

      ws.onerror = (e) => {
        setError('WebSocket scale connection error');
        setConnected(false);
      };

      ws.onclose = () => {
        setConnected(false);
        // Attempt reconnect after 2 seconds
        reconnectTimeoutRef.current = window.setTimeout(() => {
          connect();
        }, 2000);
      };
    } catch (e) {
      setError('Failed to instantiate WebSocket');
      setConnected(false);
    }
  }, [deviceId]);

  useEffect(() => {
    connect();

    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [connect]);

  const tare = useCallback(async (tareG?: number) => {
    try {
      await scaleApi.tare(deviceId, tareG);
    } catch (e: any) {
      console.error('Tare failed:', e);
    }
  }, [deviceId]);

  const zero = useCallback(async () => {
    try {
      await scaleApi.zero(deviceId);
    } catch (e: any) {
      console.error('Zero failed:', e);
    }
  }, [deviceId]);

  return {
    reading,
    connected,
    error,
    tare,
    zero,
  };
}
