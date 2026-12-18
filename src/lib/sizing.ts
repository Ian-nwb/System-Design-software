import { find } from '../data/catalog';
import { defaultHardware, hostById, hostProfile } from '../data/hosting';
import type { Hardware } from '../data/types';
import { compute, newEntry, suggest, type StackState } from './engine';

const CORE_SIZES = [1, 2, 4, 8, 16, 32, 64];
const RAM_SIZES = [0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];
const OS_MB = 300;         // the operating system and container runtime
const RAM_HEADROOM = 1.2;  // room for page cache and spikes

export interface ServerSize {
  uid: string; name: string; isNew: boolean; nodes: number;
  have: { cores: number; ramGb: number }; need: { cores: number; ramGb: number };
  ramMb: number; parts: { label: string; mb: number }[];
  replicas: Record<string, number>;
  busiest: { label: string; util: number };
  enough: boolean;         // the current server already copes
  addProxy: boolean;       // the size only works with a reverse proxy to share traffic between copies
  blocked: string;         // why no single size is enough, if so
}

const withServer = (st: StackState, uid: string, hw: Hardware, replicas: Record<string, number> = {}): StackState => ({ ...st, slots: Object.fromEntries(Object.entries(st.slots).map(([k, list]) => [k, list.map((e) => (e.uid === uid ? { ...e, hw } : replicas[e.uid] ? { ...e, replicas: replicas[e.uid] } : e))])) as StackState['slots'] });

/**
 * Smallest standard CPU and memory for each server, found by trying sizes in the model itself,
 * so following the advice always gives the result the rest of the app then shows.
 */
export function serverSizes(input: StackState): ServerSize[] {
  if (!compute(input).ready) return [];
  const plain = sizesFor(input);
  if (input.slots.proxy.length || plain.every((s) => !s.blocked)) return plain;
  // single-threaded apps need copies, and copies need something in front of them
  const helped = sizesFor({ ...input, slots: { ...input.slots, proxy: [{ ...newEntry(find('Caddy')), uid: 'proxy' }] } });
  return plain.map((s) => { const h = helped.find((x) => x.uid === s.uid); return s.blocked && h && !h.blocked ? { ...h, addProxy: true, enough: false } : s; });
}
function sizesFor(input: StackState): ServerSize[] {
  const isNew = input.slots.hosting.length === 0;
  const st = isNew ? { ...input, slots: { ...input.slots, hosting: [{ ...newEntry('custom'), uid: 'new' }] } } : input;
  return st.slots.hosting.flatMap((h) => {
    const prof = hostProfile(h.id, h.hw);
    if (!prof || prof.serverless) return [];
    const hw = h.hw ?? defaultHardware(hostById(h.id)!);
    const now = compute(st), mine = now.hosts.find((x) => x.uid === h.uid)!;
    if (!mine.components) return [];
    const fits = (s: StackState) => { const r = compute(s); return r.hosts.find((x) => x.uid === h.uid)!.util <= 0.7 && r.services.filter((x) => x.hostUid === h.uid).every((x) => x.util <= 0.7); };
    let cores = 0, replicas: Record<string, number> = {};
    for (const n of CORE_SIZES) {
      const at = withServer(st, h.uid, { ...hw, cores: n });
      if (fits(at)) { cores = n; break; }
      const more = suggest(at).replicas;
      if (fits(withServer(at, h.uid, { ...hw, cores: n }, more))) { cores = n; replicas = more; break; }
    }
    const top = CORE_SIZES[CORE_SIZES.length - 1];
    const final = compute(withServer(st, h.uid, { ...hw, cores: cores || top }, replicas));
    const row = final.hosts.find((x) => x.uid === h.uid)!;
    const perNode = (row.ramMb * RAM_HEADROOM) / h.replicas + OS_MB;
    const ramGb = RAM_SIZES.find((g) => g * 1024 >= perNode) ?? RAM_SIZES[RAM_SIZES.length - 1];
    const worst = [{ label: 'the CPU', util: row.util }, ...final.services.filter((x) => x.hostUid === h.uid)].sort((a, b) => b.util - a.util)[0];
    return [{
      uid: h.uid, name: prof.name, isNew, nodes: h.replicas, have: { cores: hw.cores, ramGb: hw.ramGb }, need: { cores: cores || top, ramGb }, ramMb: Math.round(perNode), parts: row.ramParts,
      replicas: Object.fromEntries(Object.entries(replicas).filter(([uid, n]) => n > (Object.values(st.slots).flat().find((e) => e.uid === uid)?.replicas ?? 1))),
      busiest: { label: worst.label, util: worst.util },
      addProxy: false,
      enough: !isNew && cores > 0 && hw.cores >= cores && hw.ramGb >= ramGb && fits(st),
      blocked: cores ? '' : `Even ${top} cores are not enough: ${worst.label} would be ${Math.round(worst.util * 100)}% busy. Add more nodes${st.slots.cache.length ? '' : ' or a cache'}, or reduce the work per request.`,
    }];
  });
}

export interface FunctionSize { uid: string; name: string; instances: number; memoryMb: number; limitMb: number; stranded: string[] }
/** Serverless hosts have no server to size: what matters is how many copies run at the peak and how much memory each needs. */
export function functionSizes(st: StackState): FunctionSize[] {
  const r = compute(st);
  if (!r.ready) return [];
  const busyMs = r.stages.filter((s) => ['app', 'svc', 'cache', 'db', 'ser'].includes(s.key)).reduce((n, s) => n + s.ms, 0);
  return r.hosts.flatMap((h) => {
    const apps = r.services.filter((s) => s.hostUid === h.uid && s.kind === 'app');
    if (!h.serverless || !apps.length) return [];
    const entry = st.slots.hosting.find((e) => e.uid === h.uid)!;
    const names = new Set(apps.map((a) => a.label));
    const largest = Math.max(...h.ramParts.filter((p) => names.has(p.label)).map((p) => p.mb));
    return [{
      uid: h.uid, name: h.name, limitMb: hostProfile(entry.id)!.ramBudgetMb,
      instances: Math.max(1, Math.ceil(apps.reduce((n, a) => n + a.loadRps, 0) * (busyMs / 1000))), // Little's law, one request per copy at a time
      memoryMb: [128, 256, 512, 1024, 2048, 4096, 8192].find((m) => m >= largest * RAM_HEADROOM) ?? 8192,
      stranded: h.ramParts.map((p) => p.label).filter((l) => !names.has(l)),
    }];
  });
}

/** Price guess when a stock plan is resized: in proportion to whichever of CPU or memory grew more. */
export function resized(id: string, hw: Hardware | undefined, need: { cores: number; ramGb: number }): Hardware {
  const from = hw ?? defaultHardware(hostById(id)!);
  return { ...from, ...need, cost: Math.round(from.cost * Math.max(need.cores / from.cores, need.ramGb / from.ramGb)) };
}
