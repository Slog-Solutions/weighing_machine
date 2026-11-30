import React, { useState, useEffect } from 'react';
import {
  Cpu,
  CheckCircle2,
  Zap,
  Radio,
  Sliders,
  RefreshCw,
  Usb,
  Power,
} from 'lucide-react';
import { scaleApi } from '../../services/api';
import { ScaleDevice } from '../../types';
import { useScaleStream } from '../../hooks/useScaleStream';

export const ScaleDevicesPage: React.FC = () => {
  const {
    reading,
    usbConnected,
    usbPortLabel,
    webSerialSupported,
    connectUsbScale,
    disconnectUsbScale,
  } = useScaleStream(1);

  const [selectedScale, setSelectedScale] = useState<ScaleDevice | null>(null);

  // Connection settings
  const [useMock, setUseMock] = useState<boolean>(true);
  const [comPort, setComPort] = useState<string>('AUTO');
  const [baudRate, setBaudRate] = useState<number>(9600);
  const [detectedPorts, setDetectedPorts] = useState<
    Array<{ device: string; description: string; hwid: string; is_usb_serial: boolean }>
  >([]);
  const [scanningPorts, setScanningPorts] = useState<boolean>(false);

  // Mock control sliders
  const [mockWeight, setMockWeight] = useState<number>(550.0);
  const [mockStable, setMockStable] = useState<boolean>(true);

  const [feedback, setFeedback] = useState<string | null>(null);

  const scanBackendPorts = async () => {
    setScanningPorts(true);
    try {
      const ports = await scaleApi.scanPorts();
      setDetectedPorts(ports);
    } catch (e) {
      console.error(e);
    } finally {
      setScanningPorts(false);
    }
  };

  const fetchScales = async () => {
    try {
      const data = await scaleApi.getScales();
      if (data.length > 0) {
        setSelectedScale(data[0]);
        setComPort(data[0].com_port || 'AUTO');
        setBaudRate(data[0].baud_rate || 9600);
        setUseMock(data[0].connection_type === 'MOCK');
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchScales();
    scanBackendPorts();
  }, []);

  const handleConnectUsb = async () => {
    const ok = await connectUsbScale(baudRate);
    if (ok) {
      setFeedback('USB Scale paired and streaming live! It will now auto-connect whenever plugged into any USB port.');
    }
  };

  const handleDisconnectUsb = async () => {
    await disconnectUsbScale();
    setFeedback('Disconnected browser USB scale.');
  };

  const handleApplyConnection = async () => {
    if (!selectedScale) return;
    try {
      const res = await scaleApi.connectScale(selectedScale.id, useMock, comPort, baudRate);
      setFeedback(res.message);
    } catch (e: any) {
      setFeedback(e.response?.data?.detail || 'Failed to switch connection');
    }
  };

  const handleUpdateMock = async (weight: number, isStable: boolean = true) => {
    if (!selectedScale) return;
    setMockWeight(weight);
    setMockStable(isStable);
    try {
      await scaleApi.setMockWeight(selectedScale.id, weight, isStable);
    } catch (e) {
      console.error(e);
    }
  };

  const handleSimulateDisconnect = async () => {
    if (!selectedScale) return;
    try {
      await scaleApi.setMockWeight(selectedScale.id, 0, false, undefined, false, true);
      setFeedback('Simulated physical serial cable disconnection.');
    } catch (e) {
      console.error(e);
    }
  };

  const handleSimulateOverload = async () => {
    if (!selectedScale) return;
    try {
      await scaleApi.setMockWeight(selectedScale.id, 999999, false, undefined, true, false);
      setFeedback('Simulated scale platform overload error (OL).');
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Cpu className="w-6 h-6 text-blue-500" />
            Scale Devices & Hardware Settings
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Configure COM port for Phoenix SMART 8/20 or test live workflows using the interactive Mock Scale
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-4 rounded-2xl bg-blue-950/80 border border-blue-600/80 text-blue-200 flex items-center justify-between shadow-lg">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-blue-400 shrink-0" />
            <span className="text-xs font-medium">{feedback}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-blue-400 hover:text-white text-xs font-bold">
            Dismiss
          </button>
        </div>
      )}

      {/* ================= BROWSER DIRECT USB AUTO-CONNECT (FOR CLOUD / ANY PORT) ================= */}
      <div className="rounded-3xl bg-gradient-to-r from-blue-950/60 via-slate-900 to-emerald-950/40 border border-blue-500/30 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xl">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-blue-500/20 text-blue-400 border border-blue-500/30">
              <Usb className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Direct Browser USB Scale (Cloud & Any-Port Auto-Connect)
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                    usbConnected
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {usbConnected ? `CONNECTED (${usbPortLabel})` : 'NOT PAIRED IN BROWSER'}
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Works on Vercel &amp; Render! Select your scale port once (COM3, COM4, COM5, etc.) — Chrome/Edge will automatically reconnect whenever you plug it in.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!webSerialSupported ? (
            <span className="text-xs text-amber-400 bg-amber-950/50 border border-amber-700/50 px-3 py-2 rounded-xl">
              Use Chrome or Edge browser for direct USB scale connection
            </span>
          ) : usbConnected ? (
            <button
              type="button"
              onClick={handleDisconnectUsb}
              className="px-4 py-2.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/40 text-xs font-bold flex items-center gap-2 transition-all cursor-pointer"
            >
              <Power className="w-4 h-4" />
              Disconnect USB Scale
            </button>
          ) : (
            <button
              type="button"
              onClick={handleConnectUsb}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-2 shadow-lg shadow-blue-600/30 transition-all cursor-pointer"
            >
              <Usb className="w-4 h-4" />
              Pair / Connect Any USB Scale
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ================= LEFT PANEL: PHYSICAL SCALE COM PORT SETTINGS ================= */}
        <div className="lg:col-span-6 glass-card rounded-3xl p-6 space-y-5">
          <div className="border-b border-slate-800 pb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-wide uppercase text-slate-300 flex items-center gap-2">
              <Radio className="w-4 h-4 text-blue-400" />
              Backend Host Serial Auto-Scan
            </h2>
            <span className="text-xs font-mono text-emerald-400 font-bold">{reading.status}</span>
          </div>

          {/* Connection Mode Toggle */}
          <div>
            <label className="text-xs font-medium text-slate-400 block mb-2">Driver Engine Mode</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setUseMock(true)}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-2 ${
                  useMock
                    ? 'bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-600/20'
                    : 'bg-slate-950 text-slate-400 border-slate-800'
                }`}
              >
                <Sliders className="w-4 h-4" />
                Mock Scale Provider
              </button>
              <button
                type="button"
                onClick={() => setUseMock(false)}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-2 ${
                  !useMock
                    ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-600/20'
                    : 'bg-slate-950 text-slate-400 border-slate-800'
                }`}
              >
                <Zap className="w-4 h-4" />
                Physical RS232 / USB Port
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-400">Target COM Port</label>
                <button
                  type="button"
                  onClick={scanBackendPorts}
                  className="text-[10px] text-blue-400 hover:text-blue-300 flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${scanningPorts ? 'animate-spin' : ''}`} />
                  Scan
                </button>
              </div>
              <select
                value={comPort}
                onChange={(e) => setComPort(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 font-mono"
              >
                <option value="AUTO">AUTO (Scan &amp; Connect Any Port)</option>
                {detectedPorts.map((p) => (
                  <option key={p.device} value={p.device}>
                    {p.device} — {p.description}
                  </option>
                ))}
                {comPort !== 'AUTO' && !detectedPorts.some((p) => p.device === comPort) && (
                  <option value={comPort}>{comPort}</option>
                )}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-400 block mb-1">Baud Rate</label>
              <select
                value={baudRate}
                onChange={(e) => setBaudRate(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 font-mono"
              >
                <option value={9600}>9600 bps (Standard)</option>
                <option value={4800}>4800 bps</option>
                <option value={2400}>2400 bps</option>
                <option value={19200}>19200 bps</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 font-mono text-xs text-slate-400 p-4 bg-slate-950 rounded-xl border border-slate-800">
            <div>
              <span className="text-[10px] text-slate-500 uppercase block">Scale Division</span>
              <span className="font-bold text-white">1.0 g</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 uppercase block">Max Capacity</span>
              <span className="font-bold text-white">20.00 kg</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 uppercase block">Min Load</span>
              <span className="font-bold text-white">20.0 g</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleApplyConnection}
            className="w-full py-3 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/20 transition-all cursor-pointer"
          >
            Apply Port Connection Settings
          </button>
        </div>

        {/* ================= RIGHT PANEL: INTERACTIVE MOCK HARDWARE TEST BENCH ================= */}
        <div className="lg:col-span-6 bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
          <div className="border-b border-slate-800 pb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-wide uppercase text-slate-300 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-amber-400" />
              Mock Hardware Control Panel
            </h2>
            <span className="text-xs font-mono text-slate-500">Development Simulator</span>
          </div>

          {/* Quick preset weight buttons */}
          <div>
            <label className="text-xs font-medium text-slate-400 block mb-2">Simulate Component Loads</label>
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'Zero (0g)', w: 0 },
                { label: '50g Tare', w: 50 },
                { label: '250g Sample', w: 250 },
                { label: '550g Batch', w: 550 },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() => handleUpdateMock(btn.w, true)}
                  className="py-2 px-2 text-xs font-mono font-medium rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-200 border border-slate-800 transition-colors"
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>

          {/* Weight Slider */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-slate-400">Target Simulated Gross Weight:</span>
              <span className="text-white font-bold text-sm">{mockWeight.toFixed(1)} g</span>
            </div>
            <input
              type="range"
              min={0}
              max={5000}
              step={5}
              value={mockWeight}
              onChange={(e) => handleUpdateMock(parseFloat(e.target.value), mockStable)}
              className="w-full accent-blue-500 h-2 bg-slate-950 rounded-lg cursor-pointer"
            />
          </div>

          {/* Stability and Fault Simulation Buttons */}
          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => handleUpdateMock(mockWeight, !mockStable)}
              className={`py-2 px-3 rounded-lg text-xs font-mono font-semibold border transition-all ${
                mockStable
                  ? 'bg-emerald-950/40 text-emerald-400 border-emerald-800'
                  : 'bg-amber-950/40 text-amber-400 border-amber-800 animate-pulse'
              }`}
            >
              Toggle Stability ({mockStable ? 'STABLE' : 'UNSTABLE'})
            </button>

            <button
              type="button"
              onClick={handleSimulateOverload}
              className="py-2 px-3 rounded-lg text-xs font-mono font-semibold bg-rose-950/40 text-rose-400 border border-rose-800 hover:bg-rose-900/50 transition-all"
            >
              Simulate Overload (OL)
            </button>
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={handleSimulateDisconnect}
              className="w-full py-2 px-3 rounded-lg text-xs font-mono font-semibold bg-slate-950 text-slate-400 border border-slate-800 hover:text-rose-400 hover:border-rose-800 transition-all"
            >
              Simulate Serial Cable Disconnection
            </button>
          </div>

          {/* Live Output Feed */}
          <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 font-mono text-[11px] space-y-1 text-slate-400">
            <div className="text-[10px] uppercase text-slate-500 tracking-wider">Raw Packet Inspector:</div>
            <div className="text-blue-400 font-bold truncate">
              {reading.raw_message || 'No packet received'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
