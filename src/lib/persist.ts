import { itemById } from '../data/catalog';
import { defaultHardware, hostById } from '../data/hosting';
import { SLOTS, type Hardware } from '../data/types';
import { customFrom, DEFAULT_TRAFFIC, emptySlots, NETWORKS, newEntry, peakRps, TEAM, WORKLOADS, type CallMode, type Entry, type StackState } from './engine';

// Stacks arrive from localStorage and from links other people made, so nothing is trusted: unknown ids are dropped and numbers are clamped.
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
export const clamp = (v: unknown, lo: number, hi: number, or: number) => { const n = typeof v === 'number' ? v : NaN; return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : or; };
const pick = <T extends string>(v: unknown, from: readonly string[], or: T): T => (typeof v === 'string' && from.includes(v) ? (v as T) : or);
export const cleanName = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').slice(0, 60) : '');

export const HW_LIMITS = { cores: [1, 256], ghz: [0.5, 7], ipc: [0.2, 4], ramGb: [0.25, 4096], cost: [0, 100_000] } as const;
export function cleanHardware(v: unknown): Hardware | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const h = obj(v), L = HW_LIMITS;
  return { ...(typeof h.kind === 'string' && ['paas', 'containers', 'vps', 'metal'].includes(h.kind) ? { kind: h.kind as Hardware['kind'] } : {}), cores: Math.round(clamp(h.cores, ...L.cores, 4)), ghz: clamp(h.ghz, ...L.ghz, 3), ipc: clamp(h.ipc, ...L.ipc, 1), smt: h.smt === true, ramGb: clamp(h.ramGb, ...L.ramGb, 8), cost: clamp(h.cost, ...L.cost, 0) };
}

export function sanitize(raw: unknown): StackState | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = obj(raw), slots = emptySlots(), seen = new Set<string>();
  for (const d of SLOTS) {
    const arr = obj(s.slots)[d.id];
    if (!Array.isArray(arr)) continue;
    for (const v of arr.slice(0, 50)) {
      const e = obj(v), id = String(e.id);
      if (d.id === 'hosting' ? !hostById(id) : itemById.get(id)?.slot !== d.id) continue;
      const uid = typeof e.uid === 'string' && e.uid && e.uid.length < 40 && !seen.has(e.uid) ? e.uid : newEntry(id).uid;
      seen.add(uid);
      const out: Entry = { uid, id, replicas: Math.round(clamp(e.replicas, 1, 64, 1)), calls: clamp(e.calls, 0.01, 1000, 1), mode: pick<CallMode>(e.mode, ['sync', 'parallel', 'async', 'public'], 'sync') };
      const name = cleanName(e.name), hw = d.id === 'hosting' && !hostById(id)!.serverless ? cleanHardware(e.hw) : undefined;
      if (name.trim()) out.name = name;
      if (typeof e.share === 'number') out.share = clamp(e.share, 0.01, 0.9, 0.1);
      if (typeof e.host === 'string') out.host = e.host;
      if (hw) out.hw = hw; else if (id === 'custom') out.hw = defaultHardware(hostById(id)!);
      slots[d.id].push(out);
    }
  }
  const hosts = new Set(slots.hosting.map((h) => h.uid));
  for (const d of SLOTS) for (const e of slots[d.id]) if (e.host && !hosts.has(e.host)) delete e.host;

  const c = obj(s.custom), t = obj(s.traffic), g = obj(s.goals), presets = Object.keys(WORKLOADS);
  const def = customFrom(pick(c.base, presets, 'crud'));
  const goal = (v: unknown, hi: number) => (typeof v === 'number' && v > 0 && Number.isFinite(v) ? Math.min(v, hi) : undefined);
  const traffic = {
    mode: pick<'users' | 'rps'>(t.mode, ['users', 'rps'], 'rps'), // stacks saved before the calculator existed only had a number
    dailyUsers: clamp(t.dailyUsers, 1, 1e9, DEFAULT_TRAFFIC.dailyUsers), actions: clamp(t.actions, 0.1, 1e4, DEFAULT_TRAFFIC.actions),
    requests: clamp(t.requests, 0.1, 1000, DEFAULT_TRAFFIC.requests), peak: clamp(t.peak, 1, 100, DEFAULT_TRAFFIC.peak),
  };
  return {
    slots, workload: pick(s.workload, [...presets, 'custom'], 'crud'), hitRate: clamp(s.hitRate, 0, 0.95, 0.6), team: pick(s.team, Object.keys(TEAM), 'small'),
    topology: pick(s.topology, ['same', 'cross', 'edge'], 'same'), network: pick(s.network, Object.keys(NETWORKS), 'mix'),
    targetRps: traffic.mode === 'users' ? Math.min(1e7, peakRps(traffic)) : Math.round(clamp(s.targetRps, 1, 1e7, 500)),
    custom: { base: def.base, read: clamp(c.read, 0, 1, def.read), queries: clamp(c.queries, 0, 200, def.queries), cpuMs: clamp(c.cpuMs, 0, 60_000, def.cpuMs), payloadKb: clamp(c.payloadKb, 0.1, 100_000, def.payloadKb) },
    traffic, goals: { cost: goal(g.cost, 1e7), p95: goal(g.p95, 6e5), weeks: goal(g.weeks, 1000) },
  };
}

// ------------------------------------------------------------------ share links: the whole stack travels in the part after #, which browsers never send to a server
const MAX_JSON = 200_000;
async function pump(bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream, limit: number): Promise<Uint8Array> {
  const reader = new Blob([bytes]).stream().pipeThrough(through).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { void reader.cancel(); throw new Error('too large'); }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
export async function encodeShare(st: StackState, name = ''): Promise<string> {
  const packed = await pump(new TextEncoder().encode(JSON.stringify({ v: 1, name, stack: st })), new CompressionStream('deflate-raw'), MAX_JSON);
  return btoa(Array.from(packed, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function decodeShare(code: string): Promise<{ name: string; state: StackState } | null> {
  try {
    const bytes = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const data = obj(JSON.parse(new TextDecoder().decode(await pump(bytes, new DecompressionStream('deflate-raw'), MAX_JSON))));
    const state = sanitize(data.stack);
    return state && { name: cleanName(data.name).trim(), state };
  } catch { return null; }
}
