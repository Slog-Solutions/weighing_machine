import { NormalizedReading, ScaleStatusType } from '../types';

// Minimal TypeScript declarations for Chrome/Edge Web Serial API
export interface WebSerialPortInfo {
  usbVendorId?: number;
  usbProductId?: number;
}

export interface WebSerialOptions {
  baudRate: number;
  dataBits?: 7 | 8;
  stopBits?: 1 | 2;
  parity?: 'none' | 'even' | 'odd';
  flowControl?: 'none' | 'hardware';
}

export interface WebSerialPort {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo(): WebSerialPortInfo;
  open(options: WebSerialOptions): Promise<void>;
  close(): Promise<void>;
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    getPorts(): Promise<WebSerialPort[]>;
    requestPort(options?: { filters?: Array<{ usbVendorId?: number; usbProductId?: number }> }): Promise<WebSerialPort>;
    addEventListener(type: 'connect' | 'disconnect', listener: (event: Event & { target?: WebSerialPort }) => void): void;
    removeEventListener(type: 'connect' | 'disconnect', listener: (event: Event & { target?: WebSerialPort }) => void): void;
  };
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function getSerialApi() {
  return (navigator as NavigatorWithSerial).serial;
}

export function formatPortLabel(port: WebSerialPort): string {
  const info = port.getInfo();
  if (info.usbVendorId !== undefined) {
    const vid = info.usbVendorId.toString(16).toUpperCase().padStart(4, '0');
    const pid = (info.usbProductId ?? 0).toString(16).toUpperCase().padStart(4, '0');
    // Common USB-to-Serial scale chips
    if (vid === '1A86') return `USB Scale (CH340 ${vid}:${pid})`;
    if (vid === '0403') return `USB Scale (FTDI ${vid}:${pid})`;
    if (vid === '10C4') return `USB Scale (CP210x ${vid}:${pid})`;
    if (vid === '067B') return `USB Scale (Prolific ${vid}:${pid})`;
    return `USB Scale (${vid}:${pid})`;
  }
  return 'Local Serial Scale';
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function convertToGrams(value: number, unit: string): number {
  switch (unit.toLowerCase().trim()) {
    case 'kg':
      return value * 1000.0;
    case 'lb':
      return value * 453.59237;
    case 'oz':
      return value * 28.349523;
    default:
      return value;
  }
}

// Regex patterns matching backend/app/hardware/parsers.py
const REGEX_OVERLOAD = /(OVERLOAD|OL|\+[-─_]{4,})/i;
const REGEX_UNDERLOAD = /(UNDERLOAD|UL|\-[-─_]{4,})/i;
const REGEX_PHOENIX_STANDARD =
  /(?<status>ST|US|OL|UL),\s*(?<type>GS|NT|GW|NW),\s*(?<sign>[+\-])?\s*(?<weight>\d+(?:\.\d+)?)\s*(?<unit>kg|g|lb|oz)?/i;
const REGEX_WT_DIRECT =
  /W[TN]:\s*(?<sign>[+\-])?\s*(?<weight>\d+(?:\.\d+)?)\s*(?<unit>kg|g|lb|oz)?\s*(?<status>ST|US)?/i;
const REGEX_TOLEDO_COMPACT = /=\s*(?<sign>[+\-])?\s*(?<weight>\d+(?:\.\d+)?)/i;
const REGEX_GENERIC_PADDED =
  /(?<sign>[+\-])?\s*(?<weight>\d+(?:\.\d+)?)\s*(?<unit>kg|g|lb|oz)?\s*(?<status>ST|US)?/i;

export function parseScaleLine(
  rawLine: string,
  deviceId: number = 1,
  currentTareG: number = 0
): NormalizedReading | null {
  const cleaned = rawLine.replace(/\x00/g, ' ').trim();
  if (!cleaned) return null;

  const nowIso = new Date().toISOString();

  if (REGEX_OVERLOAD.test(cleaned)) {
    return {
      device_id: deviceId,
      weight_g: 999999.0,
      gross_weight_g: 999999.0,
      tare_weight_g: currentTareG,
      net_weight_g: 999999.0,
      unit: 'g',
      stable: false,
      status: 'OVERLOAD',
      received_at: nowIso,
      reading_id: generateId(),
      raw_message: rawLine,
      is_stale: false,
    };
  }

  if (REGEX_UNDERLOAD.test(cleaned)) {
    return {
      device_id: deviceId,
      weight_g: -999999.0,
      gross_weight_g: -999999.0,
      tare_weight_g: currentTareG,
      net_weight_g: -999999.0,
      unit: 'g',
      stable: false,
      status: 'UNDERLOAD',
      received_at: nowIso,
      reading_id: generateId(),
      raw_message: rawLine,
      is_stale: false,
    };
  }

  let match = REGEX_PHOENIX_STANDARD.exec(cleaned);
  let assumeKg = false;

  if (!match) {
    match = REGEX_WT_DIRECT.exec(cleaned);
  }
  if (!match) {
    match = REGEX_TOLEDO_COMPACT.exec(cleaned);
    if (match) assumeKg = true;
  }
  if (!match) {
    match = REGEX_GENERIC_PADDED.exec(cleaned);
  }

  if (!match || !match.groups?.weight) {
    return null;
  }

  const groups = match.groups;
  let rawVal = parseFloat(groups.weight);
  if (isNaN(rawVal)) return null;
  if (groups.sign === '-') rawVal = -rawVal;

  const unitStr = (groups.unit || '').toLowerCase() || (assumeKg ? 'kg' : 'g');
  const weightG = convertToGrams(rawVal, unitStr);

  const statusFlag = (groups.status || '').toUpperCase();
  let stable = false;
  let status: ScaleStatusType = 'CONNECTED';

  if (statusFlag === 'ST') {
    stable = true;
  } else if (statusFlag === 'OL') {
    status = 'OVERLOAD';
  } else if (statusFlag === 'UL') {
    status = 'UNDERLOAD';
  }

  const weightType = (groups.type || 'GS').toUpperCase();
  let grossWeightG: number;
  let netWeightG: number;

  if (weightType === 'NT' || weightType === 'NW') {
    netWeightG = weightG;
    grossWeightG = weightG + currentTareG;
  } else {
    grossWeightG = weightG;
    netWeightG = Math.max(0, grossWeightG - currentTareG);
  }

  return {
    device_id: deviceId,
    weight_g: Math.round(weightG * 1000) / 1000,
    gross_weight_g: Math.round(grossWeightG * 1000) / 1000,
    tare_weight_g: Math.round(currentTareG * 1000) / 1000,
    net_weight_g: Math.round(netWeightG * 1000) / 1000,
    unit: 'g',
    stable,
    status,
    received_at: nowIso,
    reading_id: generateId(),
    raw_message: cleaned,
    is_stale: false,
  };
}

export class SoftwareStabilityDetector {
  private history: Array<{ ts: number; weight: number }> = [];
  constructor(
    private toleranceG: number = 0.5,
    private durationMs: number = 900,
    private minSamples: number = 2
  ) {}

  addReading(weightG: number): boolean {
    const now = Date.now();
    this.history.push({ ts: now, weight: weightG });
    this.prune(now);
    return this.isStable();
  }

  isStable(): boolean {
    const now = Date.now();
    this.prune(now);
    if (this.history.length < this.minSamples) return false;

    const spanMs = this.history[this.history.length - 1].ts - this.history[0].ts;
    if (spanMs < this.durationMs * 0.5) return false;

    const weights = this.history.map((h) => h.weight);
    const spread = Math.max(...weights) - Math.min(...weights);
    return spread <= this.toleranceG;
  }

  reset(): void {
    this.history = [];
  }

  private prune(now: number): void {
    const cutoff = now - this.durationMs;
    while (this.history.length > 0 && this.history[0].ts < cutoff) {
      this.history.shift();
    }
  }
}
