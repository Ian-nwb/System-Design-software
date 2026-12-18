import { clientKind, itemById, nativeProfile, renderMode, type ClientKind, type RenderMode } from '../data/catalog';
import { hostById, hostProfile } from '../data/hosting';
import { queueWait, usersWaitP95 } from './queueing';
import { SLOTS, type CatalogItem, type Hardware, type HostProfile, type Network, type PresetWorkload, type SlotId, type Team, type Topology, type Workload } from '../data/types';

// ------------------------------------------------------------------ state
/** how a secondary backend is reached: called by the main one (sync, parallel), fed by a queue (async), or by its own public traffic */
export type CallMode = 'sync' | 'parallel' | 'async' | 'public';
export interface Entry {
  uid: string;
  id: string;            // catalog item id, or hosting id
  name?: string;         // optional service label, e.g. "orders"
  replicas: number;      // instances (hosting entries: nodes)
  calls: number;         // calls to this service per inbound request
  mode: CallMode;        // ignored for the main backend, which is always the first backend entry
  share?: number;        // mode 'public': fraction of all inbound requests, default DEFAULT_SHARE
  host?: string;         // uid of the hosting entry it runs on (default: first hosting entry)
  hw?: Hardware;         // hosting entries: the user's own CPU, memory and price
}
export interface CustomWorkload {
  base: PresetWorkload;  // the preset it started from; decides search and realtime behaviour
  read: number;          // 0..1 of requests that only read
  queries: number;       // database queries per request, one after another
  cpuMs: number;         // your own code's CPU time per request, on the reference core
  payloadKb: number;     // size of a typical response
}
export interface Traffic { mode: 'users' | 'rps'; dailyUsers: number; actions: number; requests: number; peak: number }
export interface Goals { cost?: number; p95?: number; weeks?: number }
export interface StackState {
  slots: Record<SlotId, Entry[]>;
  workload: Workload;
  hitRate: number;       // 0..0.95
  team: Team;
  topology: Topology;
  network: Network;      // what users are connected with
  targetRps: number;     // planned load
  custom: CustomWorkload;
  traffic: Traffic;      // the sum behind targetRps, when the user starts from people
  goals: Goals;
}

export const DEFAULT_TRAFFIC: Traffic = { mode: 'users', dailyUsers: 5000, actions: 20, requests: 3, peak: 4 };
export const averageRps = (t: Traffic) => (t.dailyUsers * t.actions * t.requests) / 86_400;
/** people -> requests per second at the busiest time of day */
export const peakRps = (t: Traffic) => Math.max(1, Math.ceil(averageRps(t) * t.peak));

/** Multipliers on uncertain inputs. The plain estimate uses 1 everywhere. */
export interface Noise { cpu: (id: string) => number; data: (id: string) => number; cap: (id: string) => number; net: number; tail: number; effort: number }
const one = () => 1;
const EXACT: Noise = { cpu: one, data: one, cap: one, net: 1, tail: 1, effort: 1 };

let seq = 0;
export function newEntry(id: string, o: Partial<Entry> = {}): Entry {
  const h = hostById(id);
  return { uid: `e${++seq}${Math.random().toString(36).slice(2, 7)}`, id, replicas: h ? h.defaultNodes : 1, calls: 1, mode: 'sync', ...o };
}
export function emptySlots(): Record<SlotId, Entry[]> {
  return { frontend: [], fullstack: [], backend: [], workers: [], cache: [], database: [], search: [], broker: [], tools: [], hosting: [], proxy: [] };
}

// ------------------------------------------------------------------ results
export interface Stage { key: string; label: string; ms: number }
/** a one-tap remedy: add a component by name, run Auto-size, or resize a server */
export interface Fix { label: string; add?: string; autosize?: true; resize?: string }
export interface Insight { level: 'info' | 'warn' | 'bad' | 'good'; text: string; fix?: Fix }
/** one line of working, with the real numbers filled in */
export interface Step { label: string; how: string; value: string }
export interface EndpointRow { uid: string; label: string; main: boolean; share: number; rps: number; p50: number; p95: number; p99: number; availability: number }
export type Rating = 'good' | 'ok' | 'poor';
export interface ClientRow {
  uid: string; label: string; kind: ClientKind; mode: RenderMode; share: number; rttMs: number;
  jsKb: number; appMb: number;
  loadMs: number;        // web: LCP on a first visit. mobile: cold launch to first data
  inpMs: number;         // web only
  blame: string; rating: Rating;
}
export interface CurvePoint { users: number; p95: number }
export interface ServiceRow {
  uid: string; label: string; kind: 'app' | 'data'; slot: SlotId; replicas: number; host: string; hostUid: string;
  autoscaled: boolean;   // serverless: replicas are the platform's business
  loadRps: number;       // requests or jobs it receives at the target load
  capRps: number;        // system RPS this component can sustain alone
  util: number;          // utilisation at the target load (1 = 100%)
  needReplicas: number;  // replicas to run at <= 70% at the target load
}
export interface HostRow {
  uid: string; name: string; serverless: boolean; nodes: number; nodesNeeded: number; components: number;
  demandCores: number;   // CPU cores of work at the target load
  util: number;          // demandCores / poolCores
  poolCores: number; ramMb: number; ramBudgetMb: number; costLo: number; costHi: number;
  ramParts: { label: string; mb: number }[];
}
export interface Result {
  ready: boolean;
  grade: 'S' | 'A' | 'B' | 'C' | 'D' | '-';
  ttfb: number; p50: number; p95: number; p99: number; p95AtTarget: number;
  rps: number; coldStartMs: number; bundleKb: number; lcp: number;
  costLo: number; costHi: number; egressUsd: number;
  stages: Stage[];
  curve: CurvePoint[];
  threshold: number;
  saturationUsers: number;
  effectiveReadMs: number;
  writeAckMs: number;
  mvpDays: number; mvpWeeks: number; dx: number; complexity: number;
  ramMb: number; ramBudgetMb: number; dockerServices: number;
  services: ServiceRow[]; hosts: HostRow[]; bottleneck: string;
  targetUtil: number;
  overloaded: boolean;       // the request path cannot keep up with the target, so latency has no steady value
  steps: Step[];
  availability: number; downtimeMinPerYear: number; spofs: string[];
  serviceCount: number; chainDepth: number;
  hasWeb: boolean; appReadyMs: number; mobileShare: number;
  clients: ClientRow[];
  endpoints: EndpointRow[];  // main backend plus every service with its own traffic
  insights: Insight[];
}

export const CONCURRENCY_STEPS = [10, 50, 100, 500, 1000, 5000, 10000];
const TOPO_RTT: Record<Topology, number> = { same: 1.5, cross: 40, edge: 10 };
const CROSS_PROVIDER_RTT = 24;     // ms between two different hosting providers / regions
const MESH_MS = 0.3;               // per-hop proxy / sidecar overhead between services
const LB_MS = 0.4;                 // load balancer hop in front of a replicated service
const EGRESS_USD_PER_GB = 0.09;
const SECONDS_PER_MONTH = 2_592_000;
export interface WorkloadProfile { label: string; about: string; read: number; write: number; threshold: number; queries: number; cpuMs: number; payloadKb: number }
const W = (label: string, about: string, read: number, threshold = 300): WorkloadProfile => ({ label, about, read, write: Math.round((1 - read) * 100) / 100, threshold, queries: 1, cpuMs: 0, payloadKb: 12 });
export const WORKLOADS: Record<PresetWorkload, WorkloadProfile> = {
  crud: W('CRUD', 'People create, view and edit records: dashboards, bookings, admin tools, small shops.', 0.7),
  read: W('Read-Heavy', 'Many people view the same content: blogs, news, catalogs, landing pages.', 0.95),
  write: W('Write-Heavy / Event-Driven', 'Data mostly arrives: orders, payments, logs, tracking, sensor data.', 0.3),
  search: W('Search', 'People type and filter to find things: marketplaces, job boards, directories.', 0.85, 500),
  realtime: W('Realtime', 'Updates appear live: chat, live scores, multiplayer, shared editing.', 0.5, 150),
};
/** which preset's behaviour applies (search path, long-lived connections) */
const behaviour = (st: StackState): PresetWorkload => (st.workload === 'custom' ? st.custom.base : st.workload);
export function workloadOf(st: StackState): WorkloadProfile {
  const p = WORKLOADS[behaviour(st)];
  if (st.workload !== 'custom') return p;
  const c = st.custom;
  return { ...p, label: 'Custom', about: 'Your own numbers.', read: c.read, write: 1 - c.read, queries: c.queries, cpuMs: c.cpuMs, payloadKb: c.payloadKb };
}
export const customFrom = (base: PresetWorkload): CustomWorkload => { const p = WORKLOADS[base]; return { base, read: p.read, queries: p.queries, cpuMs: p.cpuMs, payloadKb: p.payloadKb }; };
export const TEAM = { solo: { mult: 1, premium: 0.12, label: 'Solo Dev' }, small: { mult: 0.55, premium: 0.06, label: 'Small Team (2-4)' }, senior: { mult: 0.4, premium: 0.03, label: 'Senior Systems Team' } };
const USER_RPS = 0.5;
export const DEFAULT_SHARE = 0.1;
const MAX_PUBLIC_SHARE = 0.9;      // the main backend always keeps some traffic
export interface Link { rtt: number; mbps: number; cpuMsPerKb: number; tail: number }
const LINK = {
  laptop: { rtt: 30, mbps: 50, cpuMsPerKb: 0.5, tail: 0 },
  phone: { rtt: 55, mbps: 15, cpuMsPerKb: 1, tail: 1 },
} satisfies Record<string, Link>;
/** 'mix' = web on broadband and apps on cellular; any other choice puts every client on that network */
export const NETWORKS: Record<Network, { label: string; sub: string; link?: Link }> = {
  mix: { label: 'Typical mix', sub: 'web + cellular apps' },
  wifi: { label: 'Wi-Fi', sub: '25 ms, 50 Mbps', link: { rtt: 25, mbps: 50, cpuMsPerKb: 0.5, tail: 0 } },
  '5g': { label: '5G', sub: '35 ms, 80 Mbps', link: { rtt: 35, mbps: 80, cpuMsPerKb: 1, tail: 0.7 } },
  '4g': { label: '4G', sub: '60 ms, 9 Mbps', link: { rtt: 60, mbps: 9, cpuMsPerKb: 1, tail: 1 } },
  '3g': { label: 'Slow 3G', sub: '300 ms, 1.6 Mbps', link: { rtt: 300, mbps: 1.6, cpuMsPerKb: 1.6, tail: 2 } },
};
const APP_JS_KB = 90;      // your own code on top of the framework runtime
const PAGE_KB = 120;       // CSS, fonts and the largest image
export const VITALS = { lcp: 2500, lcpPoor: 4000, inp: 200, inpPoor: 500, launch: 2000, launchPoor: 4000 };
const TARGET_UTIL = 0.7;
const SINGLE_THREADED = new Set(['JavaScript / TypeScript', 'Python', 'Ruby', 'PHP', 'R', 'Perl', 'Bash', 'Lua', 'Julia', 'Elm', 'Goose', 'HTML / CSS / JS']);
const maxCores = (i: CatalogItem) => (SINGLE_THREADED.has(i.group) ? 1 : 8);

/** Universal Scalability Law: n replicas never give n times the throughput (contention + coherency). */
export const usl = (n: number) => n / (1 + 0.04 * (n - 1) + 0.0006 * n * (n - 1));

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const r1 = (n: number) => Math.round(n * 10) / 10;

interface Sel { e: Entry; item: CatalogItem; label: string; workMs: number }
const NONE_HOST: HostProfile = { id: 'none', kind: 'vps', name: 'No host selected', rttMs: 40, edge: false, serverless: false, scale: 1, cores: 2, speed: 1, dataScale: 1, ramBudgetMb: 0, tier: '', costLo: 0, costHi: 0, devOps: 1, defaultTopology: 'same', defaultNodes: 1, maxNodes: 1, lb: true };
interface HostCtx { uid: string; prof: HostProfile; nodes: number; apps: Sel[]; data: Sel[]; demand: number; pool: number; c: number }

export function compute(st: StackState, nz: Noise = EXACT): Result {
  const insights: Insight[] = [];
  const wl = workloadOf(st);
  const sel = (slot: SlotId): Sel[] => st.slots[slot].flatMap((e) => {
    const raw = itemById.get(e.id);
    if (!raw) return [];
    // put the component on its host's CPU, so the rest of the model only sees effective numbers
    const on = st.slots.hosting.find((h) => h.uid === e.host) ?? st.slots.hosting[0];
    const prof = (on && hostProfile(on.id, on.hw)) ?? NONE_HOST;
    const cpu = prof.speed * nz.cpu(raw.id), scale = raw.svc?.managed ? 1 : prof.dataScale;
    const item: CatalogItem = { ...raw,
      runtime: raw.runtime && { ...raw.runtime, baseMs: raw.runtime.baseMs / cpu, rpsPerCore: raw.runtime.rpsPerCore > 0 ? cpu / (1 / raw.runtime.rpsPerCore + wl.cpuMs / 1000) : 0 },
      svc: raw.svc && { ...raw.svc, readMs: raw.svc.readMs * nz.data(raw.id), writeMs: raw.svc.writeMs * nz.data(raw.id), maxQps: raw.svc.maxQps * scale * nz.cap(raw.id) } };
    return [{ e, item, label: e.name?.trim() || raw.name, workMs: raw.runtime ? wl.cpuMs / cpu : 0 }];
  });
  const kind = behaviour(st);
  const topoRtt = TOPO_RTT[st.topology];

  const clients = sel('frontend');
  const kindOf = (c: Sel): ClientKind => clientKind(c.item);
  const clientWeight = sum(clients.map((c) => c.e.calls));
  const cShare = (c: Sel) => (clientWeight > 0 ? c.e.calls / clientWeight : 1);  // share of users on this client
  const webClients = clients.filter((c) => kindOf(c) === 'web');
  const linkOf = (k: ClientKind): Link => { const l = NETWORKS[st.network].link ?? (k === 'mobile' ? LINK.phone : LINK.laptop); return { ...l, rtt: l.rtt * nz.net }; };
  const nativeClients = clients.filter((c) => kindOf(c) !== 'web');
  const mobileShare = sum(clients.filter((c) => kindOf(c) === 'mobile').map(cShare));
  const nativeShare = sum(nativeClients.map(cShare));
  const fsApps = sel('fullstack');
  const proxies = sel('proxy');
  const backs = sel('backend');
  const workers = sel('workers');
  const caches = sel('cache');
  const dbs = sel('database').filter((d) => !/Object Storage/.test(d.item.group));
  const searchItems = sel('search');
  const brokers = sel('broker');
  const tools = sel('tools');
  const apps: Sel[] = [...fsApps, ...backs, ...workers];
  const heaviestFs = [...fsApps].sort((a, b) => b.e.calls - a.e.calls)[0];
  const gateway = backs[0] ?? heaviestFs ?? workers[0];
  const fsWeight = sum(fsApps.map((x) => x.e.calls));
  const fsShare = (x: Sel) => (fsWeight > 0 ? x.e.calls / fsWeight : 1); // share of requests routed to this full-stack app
  // the first backend is the main one; its stored mode does not matter
  const modeOf = (s: Sel): CallMode => (s === gateway ? 'sync' : s.e.mode);
  const publics = backs.filter((s) => modeOf(s) === 'public');
  const wantedShare = sum(publics.map((s) => s.e.share ?? DEFAULT_SHARE));
  const pubShare = (s: Sel) => (s.e.share ?? DEFAULT_SHARE) * Math.min(1, MAX_PUBLIC_SHARE / Math.max(1e-9, wantedShare));
  const mainShare = 1 - sum(publics.map(pubShare));
  const rt = gateway?.item.runtime;
  const empty = !gateway || !rt;
  const allData = [...proxies, ...caches, ...dbs, ...searchItems, ...brokers, ...sel('database').filter((d) => /Object Storage/.test(d.item.group)), ...tools];
  const everything = [...clients, ...apps, ...allData];

  // ---------------------------------------------------------------- hosts and placement
  const hostEntries = st.slots.hosting.filter((h) => hostById(h.id));
  const hosts = new Map<string, HostCtx>();
  for (const h of hostEntries) {
    const stock = hostProfile(h.id, h.hw)!;
    const prof = nz.net === 1 ? stock : { ...stock, rttMs: stock.rttMs * nz.net };
    hosts.set(h.uid, { uid: h.uid, prof, nodes: prof.serverless ? 1 : Math.max(1, Math.min(prof.maxNodes, h.replicas)), apps: [], data: [], demand: 0, pool: 0, c: 1 });
  }
  const fallback: HostCtx = { uid: 'none', prof: NONE_HOST, nodes: 1, apps: [], data: [], demand: 0, pool: 0, c: 1 };
  if (!hosts.size) hosts.set('none', fallback);
  const primaryHost = [...hosts.values()][0];
  const hostOf = (s: Sel): HostCtx => (s.e.host && hosts.get(s.e.host)) || primaryHost;
  const gwHost = gateway ? hostOf(gateway) : primaryHost;
  // embedded stores live inside the process that opens them
  const homeOf = (s: Sel): HostCtx => (s.item.svc?.embedded ? gwHost : hostOf(s));
  for (const s of apps) hostOf(s).apps.push(s);
  for (const s of [...proxies, ...caches, ...dbs, ...searchItems, ...brokers, ...tools]) if (s.item.svc && !s.item.svc.managed) homeOf(s).data.push(s);

  const replicasOf = (s: Sel) => { const h = hostOf(s).prof; return h.serverless ? h.scale : Math.max(1, s.e.replicas); };
  const proxyOn = (h: HostCtx) => proxies.find((p) => homeOf(p) === h);
  /** replicas only share traffic when something load-balances them */
  const balanced = (s: Sel) => { const h = hostOf(s); return h.prof.serverless || h.prof.lb || !!proxyOn(h); };
  const effReplicas = (s: Sel) => (balanced(s) ? replicasOf(s) : 1);
  for (const h of hosts.values()) {
    const appReplicas = sum(h.apps.map(effReplicas));
    const dataReplicas = sum(h.data.filter((d) => !d.item.svc!.embedded).map((d) => d.e.replicas));
    h.demand = appReplicas + 0.5 * dataReplicas;
    h.pool = h.prof.cores * h.nodes;
    h.c = h.prof.serverless ? h.prof.cores : h.demand > 0 ? Math.min(h.prof.cores, h.pool / h.demand) : h.prof.cores; // cores per replica, if all were busy at once
  }
  const hop = (a: HostCtx, b: HostCtx) => (a === b ? topoRtt : CROSS_PROVIDER_RTT + (st.topology === 'cross' ? 16 : 0));

  // ---------------------------------------------------------------- data path
  const cacheSel = [...caches].sort((a, b) => a.item.svc!.readMs - b.item.svc!.readMs)[0];
  const cacheSvc = cacheSel?.item.svc;
  const hit = cacheSvc ? st.hitRate : 0;
  const primarySel = dbs[0];
  const primary = primarySel?.item.svc;
  const dataHop = (s?: Sel) => (!s || !gateway || s.item.svc?.embedded ? 0 : hop(gwHost, homeOf(s)));

  const ftsSel = searchItems.find((s) => /^Search$/.test(s.item.group));
  const brokerSel = [...brokers].sort((a, b) => a.item.svc!.writeMs - b.item.svc!.writeMs)[0];
  const broker = brokerSel?.item.svc;
  const authSel = tools.find((t) => /Auth/.test(t.item.group));

  let dbRead = primary?.readMs ?? 0;
  let readHop = dataHop(primarySel);
  if (kind === 'search') {
    if (ftsSel) { dbRead = ftsSel.item.svc!.readMs; readHop = dataHop(ftsSel); }
    else if (primary) { dbRead = primary.readMs * 6 + 8; insights.push({ level: 'warn', text: 'Search workload with no search engine: falling back to table scans (~6x read latency). Add Meilisearch, Typesense or OpenSearch.', fix: { label: 'Add Meilisearch', add: 'Meilisearch' } }); }
  }

  const cacheLat = cacheSvc ? cacheSvc.readMs + dataHop(cacheSel) : 0;
  const edgeHit = st.topology === 'edge' && !!cacheSvc;
  const hitLat = edgeHit ? 2 : cacheLat;
  const effectiveReadMs = cacheSvc ? hit * hitLat + (1 - hit) * (dbRead + readHop) : dbRead + readHop;
  const serMs = (i?: CatalogItem) => (i?.runtime ? 0.12 + i.runtime.baseMs * 0.18 : 0.15);
  const dbWrite = (primary?.writeMs ?? 0) + dataHop(primarySel);
  const writeAckMs = broker ? broker.writeMs + dataHop(brokerSel) + serMs(gateway?.item) : dbWrite + serMs(gateway?.item);
  const authMs = authSel ? 1.0 + dataHop(authSel) : 0;

  // ---------------------------------------------------------------- app tier latency (service chain)
  const lb = (s: Sel) => (effReplicas(s) > 1 && !hostOf(s).prof.serverless && !(proxyOn(hostOf(s)) && (fsApps.includes(s) || s === gateway || modeOf(s) === 'public')) ? LB_MS : 0);
  const base = (s: Sel) => (s.item.runtime?.baseMs ?? 0) + s.workMs;
  let appMs = 0, svcMs = 0, chainDepth = 0;
  const entryProxy = proxyOn(gwHost) ?? proxies[0];
  const proxyMs = gateway && entryProxy ? entryProxy.item.svc!.readMs + (homeOf(entryProxy) === gwHost ? 0.15 : hop(homeOf(entryProxy), gwHost)) : 0;
  const tlsMs = gateway && !entryProxy && !gwHost.prof.serverless && !gwHost.prof.lb ? 0.8 : 0; // app terminates TLS itself
  if (gateway) {
    chainDepth = 1;
    const extra = authMs + tlsMs + (workers.length ? 0.2 : 0);
    if (backs.length) {
      appMs = base(gateway) + extra + lb(gateway);
      if (fsApps.length) { appMs += sum(fsApps.map((f) => fsShare(f) * (base(f) + hop(hostOf(f), hostOf(gateway)) + MESH_MS + lb(f)))); chainDepth++; }
      let parMax = 0;
      for (const x of backs.slice(1)) {
        if (modeOf(x) === 'async' || modeOf(x) === 'public') continue;
        const t = x.e.calls * (base(x) + hop(gwHost, hostOf(x)) + MESH_MS + serMs(x.item) + lb(x));
        if (x.e.mode === 'parallel') parMax = Math.max(parMax, t); else { svcMs += t; chainDepth++; }
      }
      if (parMax) { svcMs += parMax; chainDepth++; }
    } else if (fsApps.length) {
      appMs = sum(fsApps.map((f) => fsShare(f) * (base(f) + lb(f)))) + extra;
    } else appMs = base(gateway) + extra + lb(gateway);
  }
  const syncHops = Math.max(0, chainDepth - 1);
  const ampP95 = 1 + 0.08 * syncHops, ampP99 = 1 + 0.15 * syncHops; // tail amplification across a call chain

  // ---------------------------------------------------------------- cold starts
  const coldOf = (s: Sel) => {
    const h = hostOf(s).prof, r = s.item.runtime;
    if (!h.serverless || !r) return 0;
    if (h.id === 'cloudflare') return r.wasmEdge ? 5 : 450;
    const platform: Record<string, number> = { 'aws-lambda': 80, 'gcp-run': 350, 'azure-functions': 250 }; // container pull + start
    return r.coldStartMs + (platform[h.id] ?? 0);
  };
  const coldHost = gwHost.prof;
  let coldStartMs = gateway ? coldOf(gateway) : 0;
  if (coldHost.serverless && rt) {
    if (coldHost.id === 'cloudflare' && !rt.wasmEdge) insights.push({ level: 'warn', text: `${gateway!.item.name} is not isolate-native; Workers needs a Wasm or JS build. Cold start modelled as a 450 ms container shim.` });
  }
  if (dbs.some((d) => d.item.svc?.scaleToZero)) coldStartMs += 120;

  // ---------------------------------------------------------------- capacity
  // past maxCores a multi-threaded process still gains, but with the same contention replicas have
  const usefulCores = (s: Sel, c: number) => { const m = maxCores(s.item); return c <= m ? c : m === 1 ? 1 : m * usl(c / m); };
  const perReplicaCap = (s: Sel, c: number) => (s.item.runtime?.rpsPerCore ?? 0) * usefulCores(s, c);
  const appCap = (s: Sel, n = effReplicas(s)) => perReplicaCap(s, hostOf(s).prof.cores) * usl(n); // what its own processes can do; the server's CPU is a separate limit below
  const callsOf = (s: Sel) => {
    // load on each service per inbound request; everything behind the main backend scales with the main backend's share
    if (fsApps.includes(s)) return fsShare(s) * mainShare;
    if (s === gateway) return mainShare;
    if (modeOf(s) === 'public') return Math.max(0.001, pubShare(s));
    return Math.max(0.01, s.e.calls) * (backs.includes(s) ? mainShare : 1);
  };
  const readLoad = wl.read * (1 - hit) * wl.queries;
  const writeLoad = wl.write * (broker ? 0.6 : 1) * wl.queries;
  const dbReplicas = primarySel?.e.replicas ?? 1;
  const dbCap = primary
    ? 1 / Math.max(1e-9, readLoad / (primary.maxQps * (1 + 0.85 * (dbReplicas - 1))) + writeLoad / (primary.maxQps * 0.5))
    : Infinity;
  const brokerCap = broker ? (broker.maxQps * usl(brokerSel!.e.replicas)) / Math.max(0.05, wl.write) : Infinity;

  const onPath = (s: Sel) => !workers.includes(s) && modeOf(s) !== 'async' && modeOf(s) !== 'public';
  const caps: { label: string; cap: number; servers: number; path: boolean; host?: HostCtx; cpu?: true }[] = apps.filter((s) => s.item.runtime && s.item.runtime.rpsPerCore > 0).map((s) => ({ label: s.label, cap: appCap(s) / callsOf(s), servers: usefulCores(s, hostOf(s).prof.cores) * effReplicas(s), path: onPath(s), host: hostOf(s) }));
  const proxyLoad = (p: Sel) => Math.max(0.01, sum(homeOf(p).apps.filter((x) => !workers.includes(x) && modeOf(x) !== 'async').map(callsOf)));
  const proxyCap = (p: Sel, n = p.e.replicas) => (p.item.svc!.maxQps * usl(n)) / proxyLoad(p);
  for (const p of proxies) caps.push({ label: p.label, cap: proxyCap(p), servers: 2 * p.e.replicas, path: p === entryProxy });
  if (primary) caps.push({ label: primarySel.label, cap: dbCap, servers: 8 * dbReplicas, path: true });
  if (broker) caps.push({ label: brokerSel!.label, cap: brokerCap, servers: 4 * brokerSel!.e.replicas, path: wl.write > 0 });
  // Each server's CPU is shared by everything on it, in proportion to the work done: idle components cost nothing.
  // work = core-seconds per inbound request. A data store at its own limit is taken to keep the cores of its node(s) busy.
  const work = new Map<HostCtx, number>();
  const heaviest = new Map<HostCtx, { label: string; w: number }>();
  const addWork = (s: Sel, h: HostCtx, w: number) => {
    if (h.prof.serverless || !Number.isFinite(w)) return;
    work.set(h, (work.get(h) ?? 0) + w);
    if (w > (heaviest.get(h)?.w ?? 0)) heaviest.set(h, { label: s.label, w });
  };
  const storeWork = (s: Sel, cap: number) => { if (!s.item.svc!.managed && Number.isFinite(cap)) addWork(s, homeOf(s), (homeOf(s).prof.cores * Math.min(homeOf(s).nodes, s.e.replicas)) / cap); };
  for (const s of apps) if (s.item.runtime && s.item.runtime.rpsPerCore > 0) addWork(s, hostOf(s), callsOf(s) / s.item.runtime.rpsPerCore);
  for (const p of proxies) storeWork(p, proxyCap(p));
  if (primary) storeWork(primarySel, dbCap);
  if (broker) storeWork(brokerSel!, brokerCap);
  for (const [h, w] of work) if (w > 0) caps.push({ label: `${h.prof.name} CPU, mostly ${heaviest.get(h)!.label}`, cap: h.pool / w, servers: h.pool, path: h.apps.some(onPath), host: h, cpu: true });
  const bottle = caps.length ? caps.reduce((a, b) => (b.cap < a.cap ? b : a)) : { label: '', cap: 0, servers: 1, path: true, host: undefined, cpu: undefined };
  const rps = rt ? Math.max(1, Math.round(bottle.cap)) : 0;
  const burst = broker ? (kind === 'write' ? 1.8 : 1.3) : 1;
  const effEff = rt ? (kind === 'realtime' ? rt.concurrencyEfficiency ** 1.5 : rt.concurrencyEfficiency) : 0.5;
  const satByRuntime = apps.length ? Math.min(...apps.filter((s) => s.item.runtime && s.item.runtime.rpsPerCore > 0).map((s) => (s.item.runtime!.saturationPoint * usl(effReplicas(s))) / callsOf(s))) : 1;
  const saturationUsers = rt ? Math.max(10, Math.min(satByRuntime * burst, rps / USER_RPS)) : 1;

  // ---------------------------------------------------------------- latency
  const dataMs = wl.queries * (wl.read * effectiveReadMs + wl.write * (writeAckMs - serMs(gateway?.item))) + wl.write * serMs(gateway?.item);
  const avgLink = (f: (l: Link) => number) => (clients.length ? sum(clients.map((c) => cShare(c) * f(linkOf(kindOf(c))))) : f(linkOf('web')));
  const lastMileExtra = avgLink((l) => l.rtt) - LINK.laptop.rtt; // relative to the broadband user built into host RTTs
  const linkTail = avgLink((l) => l.tail);
  const dnsTls = gwHost.prof.rttMs * (kind === 'realtime' ? 0.15 : 1) + lastMileExtra;
  const edgeOf = (h: HostCtx) => (h.prof.edge || st.topology === 'edge' ? 4 : 18 + (st.topology === 'cross' ? topoRtt * 0.5 : 0));
  const edgeCdn = edgeOf(gwHost);
  const cacheStage = cacheSvc ? wl.queries * wl.read * hit * hitLat : 0;
  const serStage = wl.write * serMs(gateway?.item) + 0.1;
  const dbStage = Math.max(0, dataMs - cacheStage - wl.write * serMs(gateway?.item));
  const ttfb = dnsTls + edgeCdn + proxyMs + appMs + svcMs + cacheStage + dbStage + serStage;
  const p50 = ttfb - dnsTls * 0.4;
  const missRate = cacheSvc ? 1 - hit : 1;
  const tailBase = 1 + (0.6 + missRate * 0.6 + (1 - effEff) * 1.6) * nz.tail;
  const flatten = broker && kind === 'write' ? 0.8 : broker ? 0.92 : 1;
  const p95 = p50 * tailBase * flatten * ampP95 * (1 + 0.25 * linkTail);
  const p99 = p50 * (tailBase * 1.55 + (1 - effEff) * 1.5) * flatten * ampP99 * (1 + 0.6 * linkTail) + (coldHost.serverless ? coldStartMs * 0.85 : 0);
  /** a service with its own traffic: user -> edge -> proxy -> service -> shared data, never through the main backend */
  const publicLatency = (s: Sel) => {
    const h = hostOf(s), r = s.item.runtime!;
    const px = proxyOn(h) ?? proxies[0];
    const extraHop = (d?: Sel) => (!d || d.item.svc?.embedded ? 0 : hop(h, homeOf(d)) - dataHop(d)); // data may sit closer or farther than it is from the main backend
    const readSel = kind === 'search' && ftsSel ? ftsSel : primarySel;
    const data = dataMs + wl.queries * (wl.read * (hit * (edgeHit ? 0 : extraHop(cacheSel)) + (1 - hit) * extraHop(readSel)) + wl.write * extraHop(brokerSel ?? primarySel));
    const net = h.prof.rttMs * (kind === 'realtime' ? 0.15 : 1) + lastMileExtra;
    const own = edgeOf(h) + (px ? px.item.svc!.readMs + (homeOf(px) === h ? 0.15 : hop(homeOf(px), h)) : !h.prof.serverless && !h.prof.lb ? 0.8 : 0) + base(s) + authMs + lb(s) + data + 0.1;
    const eff = kind === 'realtime' ? r.concurrencyEfficiency ** 1.5 : r.concurrencyEfficiency;
    const mid = own + net * 0.6, tail = 1 + (0.6 + missRate * 0.6 + (1 - eff) * 1.6) * nz.tail;
    const cold = h.prof.serverless ? (coldOf(s) + (dbs.some((d) => d.item.svc?.scaleToZero) ? 120 : 0)) * 0.85 : 0;
    return { p50: r1(mid), p95: r1(mid * tail * flatten * (1 + 0.25 * linkTail)), p99: r1(mid * (tail * 1.55 + (1 - eff) * 1.5) * flatten * (1 + 0.6 * linkTail) + cold) };
  };
  const webW = sum(webClients.map((c) => c.e.calls));
  const webAvg = (k: 'bundleKb') => (webClients.length ? sum(webClients.map((c) => (c.item.client?.[k] ?? 0) * c.e.calls)) / Math.max(1e-9, webW) : fsApps[0]?.item.client?.[k] ?? 0);
  const bundleKb = webAvg('bundleKb');
  const hasWeb = webClients.length > 0 || fsApps.length > 0;
  const nativeRender = nativeShare > 0 ? sum(nativeClients.map((c) => cShare(c) * (c.item.client?.renderMs ?? 50))) / nativeShare : 0;
  // ---------------------------------------------------------------- what each user sees
  const serverMs = empty ? 0 : ttfb - dnsTls; // edge + proxy + app + data, without the user's own network
  const rate = (v: number, good: number, poor: number): Rating => (v <= good ? 'good' : v <= poor ? 'ok' : 'poor');
  const worst = (a: Rating, b: Rating): Rating => (a === 'poor' || b === 'poor' ? 'poor' : a === 'ok' || b === 'ok' ? 'ok' : 'good');
  const clientRow = (c: Sel, share: number): ClientRow => {
    const kind = kindOf(c), l = linkOf(kind), mode = renderMode(c.item);
    const common = { uid: c.e.uid, label: c.label, kind, mode, share, rttMs: l.rtt };
    const connect = l.rtt * 3; // DNS, TCP, TLS
    const down = (kb: number) => (kb * 8) / l.mbps;
    const paint = c.item.client?.renderMs ?? 50;
    if (kind === 'mobile') {
      const n = nativeProfile(c.item.name);
      const loadMs = Math.round(n.launchMs + (empty ? 0 : connect + l.rtt + serverMs + down(wl.payloadKb)) + paint);
      return { ...common, jsKb: 0, appMb: n.appMb, loadMs, inpMs: 0, blame: n.launchMs > connect + serverMs ? 'app launch' : 'network and API', rating: rate(loadMs, VITALS.launch, VITALS.launchPoor) };
    }
    const jsKb = Math.round((c.item.client?.bundleKb ?? 0) + (mode === 'Static' ? 15 : APP_JS_KB));
    const cdn = hostOf(c).prof.edge ? 8 : 40;
    const exec = jsKb * l.cpuMsPerKb;
    const net = connect + l.rtt + down(PAGE_KB);
    const js = down(jsKb) + exec;
    const api = empty ? 0 : l.rtt + serverMs + down(wl.payloadKb);
    // SPA: shell, then JS, then data. SSR: server renders first. Static: straight from the CDN.
    const loadMs = Math.round(net + paint + (mode === 'SPA' ? cdn + l.rtt + js + api : mode === 'SSR' ? serverMs : cdn));
    const inpMs = Math.round(40 + exec * 0.6);
    const blame = mode === 'SPA' && js > net ? 'JavaScript download and execution' : api > net && mode !== 'Static' ? 'API and server time' : 'network and page weight';
    return { ...common, jsKb, appMb: 0, loadMs, inpMs, blame, rating: worst(rate(loadMs, VITALS.lcp, VITALS.lcpPoor), rate(inpMs, VITALS.inp, VITALS.inpPoor)) };
  };
  const clientRows = clients.length ? clients.map((c) => clientRow(c, cShare(c))) : fsApps.map((f) => clientRow(f, fsShare(f)));
  const webRows = clientRows.filter((c) => c.kind === 'web');
  const lcp = webRows.length ? sum(webRows.map((c) => c.loadMs * c.share)) / Math.max(1e-9, sum(webRows.map((c) => c.share))) : 0;

  const curve = CONCURRENCY_STEPS.map((users) => ({ users, p95: r1(p95 + (empty ? 0 : usersWaitP95(users, p50, 1000 / USER_RPS, saturationUsers * USER_RPS))) }));
  const targetUtil = rps ? st.targetRps / rps : 0;
  // every station on the request path queues on its own; the worst one supplies the tail, the others their average
  // on one server, requests queue either for a process or for the CPU, whichever is scarcer, not for both
  const cpuBound = (h?: HostCtx) => { const cpu = caps.find((c) => c.cpu && c.host === h); return !!cpu && caps.every((c) => c.cpu || c.host !== h || c.cap >= cpu.cap); };
  const waits = caps.filter((c) => c.path && (!c.host || !!c.cpu === cpuBound(c.host))).map((c) => ({ ...c, ...queueWait(st.targetRps, c.cap, c.servers) }));
  const worstWait = waits.reduce<(typeof waits)[number] | undefined>((a, b) => (!a || b.p95 > a.p95 || (b.p95 === a.p95 && b.cap < a.cap) ? b : a), undefined);
  const overloaded = !empty && waits.some((w) => w.mean === Infinity);
  const meanWaitMs = overloaded ? Infinity : sum(waits.map((w) => w.mean));
  // with no steady state, report the wait one minute into the overload so that worse still sorts as worse
  const p95AtTarget = r1(p95 + (overloaded ? 60_000 * (st.targetRps / Math.min(...waits.map((w) => w.cap))) : Math.min(60_000, worstWait ? meanWaitMs - worstWait.mean + Math.max(worstWait.p95, worstWait.mean) : 0)));

  let grade: Result['grade'] = 'D';
  if (p95 < 60 && rps >= 20000) grade = 'S';
  else if (p95 < 120 && rps >= 8000) grade = 'A';
  else if (p95 < 250 && rps >= 2000) grade = 'B';
  else if (p95 < 600 && rps >= 500) grade = 'C';

  // ---------------------------------------------------------------- per-component rows at the target load
  const need = (cap1: (n: number) => number, load: number) => { for (let n = 1; n <= 64; n++) if (cap1(n) >= load / TARGET_UTIL) return n; return 64; };
  const services: ServiceRow[] = [];
  for (const s of apps) {
    if (!s.item.runtime || s.item.runtime.rpsPerCore <= 0) continue;
    const cap = appCap(s) / callsOf(s);
    services.push({ uid: s.e.uid, label: s.label, kind: 'app', slot: fsApps.includes(s) ? 'fullstack' : workers.includes(s) ? 'workers' : 'backend', autoscaled: hostOf(s).prof.serverless, loadRps: Math.round(st.targetRps * callsOf(s)), replicas: replicasOf(s), host: hostOf(s).prof.name, hostUid: hostOf(s).uid, capRps: Math.round(cap), util: st.targetRps / cap, needReplicas: balanced(s) ? need((n) => appCap(s, n) / callsOf(s), st.targetRps) : replicasOf(s) });
  }
  for (const p of proxies) services.push({ uid: p.e.uid, label: p.label, kind: 'data', slot: 'proxy', autoscaled: false, loadRps: Math.round(st.targetRps * proxyLoad(p)), replicas: p.e.replicas, host: homeOf(p).prof.name, hostUid: homeOf(p).uid, capRps: Math.round(proxyCap(p)), util: st.targetRps / proxyCap(p), needReplicas: need((n) => proxyCap(p, n), st.targetRps) });
  if (primary) services.push({ uid: primarySel.e.uid, label: primarySel.label, kind: 'data', slot: 'database', autoscaled: false, loadRps: st.targetRps, replicas: dbReplicas, host: homeOf(primarySel).prof.name, hostUid: homeOf(primarySel).uid, capRps: Math.round(dbCap), util: st.targetRps / dbCap, needReplicas: need((n) => 1 / Math.max(1e-9, readLoad / (primary.maxQps * (1 + 0.85 * (n - 1))) + writeLoad / (primary.maxQps * 0.5)), st.targetRps) });
  if (broker) services.push({ uid: brokerSel!.e.uid, label: brokerSel!.label, kind: 'data', slot: 'broker', autoscaled: false, loadRps: Math.round(st.targetRps * wl.write), replicas: brokerSel!.e.replicas, host: homeOf(brokerSel!).prof.name, hostUid: homeOf(brokerSel!).uid, capRps: Math.round(brokerCap), util: st.targetRps / brokerCap, needReplicas: need((n) => (broker.maxQps * usl(n)) / Math.max(0.05, wl.write), st.targetRps) });

  // ---------------------------------------------------------------- host rows, RAM, cost
  const ramOf = (s: Sel) => (s.item.runtime ? (s.item.runtime.ramMb * (hostOf(s).prof.serverless ? 1 : s.e.replicas)) : 0) + (s.item.svc ? s.item.svc.ramMb * s.e.replicas : 0);
  const hostRows: HostRow[] = [];
  let totalRam = 0, totalBudget = 0, costLo = 0, costHi = 0;
  const used = new Set<HostCtx>();
  for (const s of [...apps, ...allData, ...webClients]) used.add(s.item.svc?.embedded ? gwHost : hostOf(s));
  for (const h of hosts.values()) {
    const ram = sum([...h.apps, ...h.data].map(ramOf));
    const comps = h.apps.length + h.data.length;
    const demandCores = (work.get(h) ?? 0) * st.targetRps;
    const nodesNeeded = h.prof.serverless ? 1 : Math.max(1, Math.min(64, Math.ceil(demandCores / TARGET_UTIL / h.prof.cores)), Math.ceil(ram / Math.max(1, h.prof.ramBudgetMb || 1e12)));
    const budget = h.prof.serverless ? 0 : h.prof.ramBudgetMb * h.nodes;
    const lo = h.prof.serverless ? h.prof.costLo : h.prof.costLo * h.nodes, hi = h.prof.serverless ? h.prof.costHi : h.prof.costHi * h.nodes;
    if (used.has(h) || hosts.size === 1) { costLo += lo; costHi += hi; }
    hostRows.push({ uid: h.uid, name: h.prof.name, serverless: h.prof.serverless, nodes: h.nodes, nodesNeeded, components: comps, demandCores: demandCores < 0.1 ? Math.round(demandCores * 1000) / 1000 : r1(demandCores), util: h.prof.serverless ? 0 : demandCores / h.pool, poolCores: h.pool, ramMb: Math.round(ram), ramBudgetMb: budget, costLo: lo, costHi: hi, ramParts: [...h.apps, ...h.data].map((x) => ({ label: x.label, mb: ramOf(x) })) });
    totalRam += ram; totalBudget += budget;
  }
  const managedSel = allData.filter((s) => s.item.svc?.managed);
  costLo += sum(managedSel.map((m) => m.item.svc!.costLo * m.e.replicas));
  costHi += sum(managedSel.map((m) => m.item.svc!.costHi * m.e.replicas));
  // egress: traffic that crosses a provider boundary on every request
  let crossings = 0;
  if (gateway) {
    for (const s of backs.slice(1)) if ((modeOf(s) === 'sync' || modeOf(s) === 'parallel') && hostOf(s) !== gwHost) crossings += callsOf(s);
    for (const s of [cacheSel, primarySel, brokerSel]) if (s && !s.item.svc?.embedded) {
      if (homeOf(s) !== gwHost) crossings += mainShare;
      for (const x of publics) if (homeOf(s) !== hostOf(x)) crossings += pubShare(x);
    }
    if (backs.length) for (const f of fsApps) if (hostOf(f) !== gwHost) crossings += fsShare(f) * mainShare;
  }
  const egressUsd = Math.round(((st.targetRps * crossings * wl.payloadKb * 1024 * SECONDS_PER_MONTH) / 1e9) * EGRESS_USD_PER_GB);
  costLo += egressUsd; costHi += egressUsd;

  // ---------------------------------------------------------------- availability
  const A = { app: 0.995, data: 0.995, broker: 0.997, managed: 0.9995, serverless: 0.9995, embedded: 0.999 };
  const domains = (s: Sel) => { const h = hostOf(s).prof; if (h.serverless || s.item.svc?.managed) return 3; return Math.max(1, Math.min(s.item.runtime ? effReplicas(s) : s.e.replicas, hostOf(s).nodes)); };
  let avail = 1;
  const spofs: string[] = [];
  const series: { s: Sel; a: number }[] = [
    ...apps.filter((s) => modeOf(s) !== 'async' && modeOf(s) !== 'public').map((s) => ({ s, a: A.app })),
    ...(entryProxy && !gwHost.prof.serverless ? [{ s: entryProxy, a: 0.998 }] : []),
    ...(primarySel ? [{ s: primarySel, a: primary!.managed ? A.managed : primary!.embedded ? A.embedded : A.data }] : []),
    ...(brokerSel && wl.write > 0.5 ? [{ s: brokerSel, a: broker!.managed ? A.managed : A.broker }] : []),
    ...(authSel ? [{ s: authSel, a: A.data }] : []),
  ];
  for (const { s, a } of series) {
    const d = domains(s);
    avail *= 1 - (1 - a) ** d;
    if (d === 1 && !s.item.svc?.managed && !hostOf(s).prof.serverless) spofs.push(s.label);
  }
  const hostAvail = (h: HostCtx) => (h.prof.serverless ? A.serverless : 0.999);
  // a host that only runs services with their own traffic cannot take the main backend down
  const publicOnly = (h: HostCtx) => h.apps.length > 0 && h.data.length === 0 && h.apps.every((x) => modeOf(x) === 'public') && !webClients.some((c) => hostOf(c) === h);
  for (const h of used) if (!publicOnly(h)) avail *= hostAvail(h);
  const publicAvail = (s: Sel) => {
    const shared = series.filter((x) => !x.s.item.runtime).map((x) => 1 - (1 - x.a) ** domains(x.s));
    const on = new Set([hostOf(s), ...series.filter((x) => !x.s.item.runtime && !x.s.item.svc?.managed).map((x) => homeOf(x.s))]);
    return [...shared, 1 - (1 - A.app) ** domains(s), ...[...on].map(hostAvail)].reduce((a, b) => a * b, 1);
  };
  const endpoints: EndpointRow[] = !gateway || !rt ? [] : [
    { uid: gateway.e.uid, label: gateway.label, main: true, share: mainShare, rps: Math.round(st.targetRps * mainShare), p50: r1(p50), p95: r1(p95), p99: r1(p99), availability: avail },
    ...publics.map((s) => ({ uid: s.e.uid, label: s.label, main: false, share: pubShare(s), rps: Math.round(st.targetRps * pubShare(s)), ...publicLatency(s), availability: publicAvail(s) })),
  ];
  const downtimeMinPerYear = Math.round((1 - avail) * 525600);

  // ---------------------------------------------------------------- dev time
  const serviceCount = backs.length + fsApps.length + workers.length;
  const allSvc = everything.filter((s) => s.item.svc);
  const containers = sum(allSvc.map((s) => (s.item.svc!.dockerServices ?? 0) * (s.item.svc!.managed ? 0 : s.e.replicas))) + sum(apps.map(replicasOf).map((n, i) => (hostOf(apps[i]).prof.serverless ? 1 : n)));
  const hostOps = sum([...used].map((h) => h.prof.devOps + (h.prof.serverless ? 0 : (h.nodes - 1) * 0.5)));
  const setup = sum(clients.map((c) => (kindOf(c) === 'mobile' ? 4 : 0))) + sum(allSvc.map((s) => s.item.svc!.setupDays)) + hostOps + containers * 0.3 + Math.max(0, used.size - 1) * 2 + Math.max(0, serviceCount - 1) * 2.5;
  const build = (backs[0]?.item.runtime?.verbosity ?? 0) * 12 + sum(backs.slice(1).map((s) => s.item.runtime!.verbosity * 7)) + (fsApps[0]?.item.runtime?.verbosity ?? 0) * 10 + sum(fsApps.slice(1).map((f) => f.item.runtime!.verbosity * 7)) + (clients[0]?.item.runtime?.verbosity ?? 0) * 8 + sum(clients.slice(1).map((c) => c.item.runtime!.verbosity * 6)) + sum(workers.map((w) => w.item.runtime!.verbosity * 3));
  const msPenalty = 1 + Math.max(0, serviceCount - 1) * TEAM[st.team].premium;
  const complexityPenalty = (st.team === 'solo' ? 1 + containers * 0.04 : st.team === 'small' ? 1 + containers * 0.015 : 1) * msPenalty;
  const mvpDays = Math.round(nz.effort * (build + setup) * TEAM[st.team].mult * complexityPenalty * 10) / 10;
  const dxParts = [...backs, ...fsApps, ...clients].filter((x): x is Sel => !!x).map((s) => s.item.runtime!.dx);
  const dxTools = Math.min(2, sum(proxies.map((p) => (/Caddy/.test(p.item.name) ? 0.3 : /Traefik/.test(p.item.name) ? 0.2 : 0))) + tools.filter((t) => /Observability/.test(t.item.group)).length + tools.filter((t) => t.item.kind === 'admin').length * 0.5);
  const dx = dxParts.length ? Math.min(10, Math.round((sum(dxParts) / dxParts.length + dxTools - Math.max(0, containers - 6) * 0.2 - Math.max(0, serviceCount - 3) * 0.3) * 10) / 10) : 0;
  const complexity = Math.min(10, Math.round((containers * 0.5 + setup * 0.12 + (used.size - 1) * 1.2) * 10) / 10);

  // ---------------------------------------------------------------- insights
  const selfHostedAll = allData.filter((s) => s.item.svc && !s.item.svc.managed && !s.item.svc.embedded);
  if (empty) insights.push({ level: 'info', text: clients.length ? 'Client load times are shown without an API. Add a Backend API, or a Full-Stack framework, for server latency, capacity and cost.' : 'Add a web or mobile client, then a backend, to get estimates.' });
  for (const h of hostRows) {
    if (!h.serverless && h.ramBudgetMb && h.ramMb > h.ramBudgetMb) insights.push({ level: 'bad', text: `${h.name}: ${h.ramMb} MB of services exceeds ${h.nodes} node(s) x ${Math.round(h.ramBudgetMb / h.nodes)} MB. It needs more memory, more nodes (${h.nodesNeeded}) or fewer heavy services.`, fix: { label: 'Use the right size', resize: h.uid } });
    else if (!h.serverless && h.util > TARGET_UTIL) insights.push({ level: 'warn', text: `${h.name}: this traffic keeps ${h.demandCores} of its ${h.poolCores} core${h.poolCores === 1 ? '' : 's'} busy. Add cores or nodes to get under 70%.`, fix: { label: 'Use the right size', resize: h.uid } });
  }
  for (const h of hosts.values()) if (h.prof.serverless && h.data.length) insights.push({ level: 'warn', text: `${h.prof.name} cannot host ${h.data.length} self-hosted service(s); move them to a VM/Kubernetes host or use managed equivalents.` });
  if (coldHost.serverless && rt && coldStartMs > 500) insights.push({ level: 'warn', text: `Cold start of ${Math.round(coldStartMs)} ms will dominate p99 on ${coldHost.name}.` });
  if (hit === 0 && cacheSvc) insights.push({ level: 'info', text: 'A cache is selected but the hit rate is 0%. Raise the slider to see its effect.' });
  if (!cacheSvc && kind === 'read' && primary) insights.push({ level: 'warn', text: 'Read-heavy workload with no cache: every read pays the full database round trip.', fix: { label: 'Add Valkey', add: 'Valkey' } });
  if (kind === 'write' && !broker) insights.push({ level: 'warn', text: 'Write-heavy workload without a message broker: writes block on the database and bursts widen p95/p99.', fix: { label: 'Add NATS', add: 'NATS' } });
  if (broker && wl.write > 0.5) insights.push({ level: 'good', text: 'Broker decouples writes: the HTTP response returns on ingest ACK and bursts flatten.' });
  if (st.topology === 'cross' && primary && !primary.embedded) insights.push({ level: 'warn', text: 'Cross-region topology adds ~40 ms to every database and cache call. Co-locate data with compute or cache at the edge.' });
  if (rt && rt.concurrencyEfficiency < 0.6) insights.push({ level: 'warn', text: `${gateway!.item.name} saturates early (about ${Math.round(saturationUsers).toLocaleString('en-US')} concurrent users).` });
  if (dbs.length > 1) insights.push({ level: 'info', text: `${dbs.length} databases selected; the first (${dbs[0].label}) drives the hot path, the rest add RAM and ops cost.` });
  if (primary?.embedded && (hostEntries.length > 1 || gwHost.nodes > 1 || dbs[0].e.replicas > 1 || publics.length > 0)) insights.push({ level: 'warn', text: 'Embedded storage ties state to a single process; replicas or extra nodes need a networked database.' });
  if (dbReplicas > 1 && wl.write >= 0.3) insights.push({ level: 'info', text: `${dbReplicas} database replicas use async replication: reads can lag writes, so read-your-writes needs routing to the primary.` });
  for (const s of apps) if (!hostOf(s).prof.serverless && s.e.replicas > 1 && SINGLE_THREADED.has(s.item.group) === false && hostOf(s).c < 1) insights.push({ level: 'info', text: `${s.label}: replicas share fewer than one core each; they add resilience, not throughput.` });
  for (const s of apps) if (!hostOf(s).prof.serverless && SINGLE_THREADED.has(s.item.group) && s.e.replicas === 1 && hostOf(s).prof.cores > 1) insights.push({ level: 'info', text: `${s.label} (${s.item.group}) uses one core per process; run ${Math.min(hostOf(s).prof.cores * hostOf(s).nodes, 4)} replicas (cluster / process manager) to use the host.` });
  if (used.size > 1) {
    const names = [...used].map((h) => h.prof.name).join(', ');
    insights.push({ level: 'info', text: `Multi-provider layout (${names}). Calls between providers add ${CROSS_PROVIDER_RTT} ms each${egressUsd ? ` and about $${egressUsd}/month egress at ${st.targetRps.toLocaleString('en-US')} RPS` : ''}.` });
  }
  if (serviceCount > 1 && st.team === 'solo') insights.push({ level: 'warn', text: `${serviceCount} services for a solo developer: expect heavy operational overhead. A modular monolith ships faster.` });
  if (chainDepth >= 4) insights.push({ level: 'warn', text: `Synchronous chain depth ${chainDepth} compounds tail latency (p99 x${ampP99.toFixed(2)}). Make some calls parallel or async.` });
  if (serviceCount > 3 && !tools.some((t) => /Observability/.test(t.item.group))) insights.push({ level: 'warn', text: 'More than 3 services without observability: add Grafana LGTM (OpenTelemetry) for distributed tracing.', fix: { label: 'Add Grafana', add: 'Grafana LGTM' } });
  if (backs.some((s) => modeOf(s) === 'async') && !broker) insights.push({ level: 'warn', text: 'Async service calls selected but there is no message broker to carry them.', fix: { label: 'Add NATS', add: 'NATS' } });
  if (workers.length && !broker) insights.push({ level: 'info', text: 'Workers usually consume jobs from a broker or queue. Add one to decouple them from requests.', fix: { label: 'Add NATS', add: 'NATS' } });
  if (rps && targetUtil > 1) insights.push({ level: 'bad', text: `Target ${st.targetRps.toLocaleString('en-US')} RPS exceeds capacity (${rps.toLocaleString('en-US')}). Bottleneck: ${bottle.label}.`, fix: bottle.cpu ? undefined : { label: 'Auto-size', autosize: true } });
  else if (rps && targetUtil > TARGET_UTIL) insights.push({ level: 'warn', text: `At ${st.targetRps.toLocaleString('en-US')} RPS ${bottle.label} runs at ${Math.round(targetUtil * 100)}%, so a traffic spike could overload it. Add capacity to get back under 70%.`, fix: bottle.cpu ? undefined : { label: 'Auto-size', autosize: true } });
  if (cacheSvc && primary && rps) {
    const noCache = (st.targetRps * wl.read * wl.queries) / (primary.maxQps * (1 + 0.85 * (dbReplicas - 1)));
    if (noCache > 1) insights.push({ level: 'warn', text: `If the cache fails, reads alone would load the database to ${Math.round(noCache * 100)}% of capacity.` });
  }
  // ---- services with their own traffic
  if (wantedShare > MAX_PUBLIC_SHARE) insights.push({ level: 'warn', text: `Services with their own traffic ask for ${Math.round(wantedShare * 100)}% of requests. They were scaled down to 90% so ${gateway!.label} keeps some; if it should not, make another backend the main one.` });
  for (const x of publics) {
    const h = hostOf(x);
    if (!proxies.length && !h.prof.serverless && !h.prof.lb) insights.push({ level: 'warn', text: `${x.label} gets its own traffic, but ${h.prof.name} has no reverse proxy to route to it. Add one with a path or subdomain rule, such as api.example.com and hooks.example.com.`, fix: { label: 'Add Caddy', add: 'Caddy' } });
  }
  if (publics.length && primary) insights.push({ level: 'info', text: `${[gateway!, ...publics].map((x) => x.label).join(' and ')} share ${primarySel.label}. Let one service own each table and its migrations, so they do not break each other.` });

  // ---- clients
  for (const c of clientRows) if (c.rating !== 'good') insights.push({ level: c.rating === 'poor' ? 'bad' : 'warn', text: c.kind === 'mobile'
    ? `${c.label}: cold launch to first data takes ${(c.loadMs / 1000).toFixed(1)} s (aim for ${VITALS.launch / 1000} s). Mostly ${c.blame}; show cached data first and preload the first request.`
    : `${c.label}: LCP ${(c.loadMs / 1000).toFixed(1)} s, INP ${c.inpMs} ms (limits 2.5 s and 200 ms). Mostly ${c.blame}${c.mode === 'SPA' ? '; split the bundle or render the first view on the server' : ''}.` });
  if (nativeClients.length) {
    if (lastMileExtra >= 1) insights.push({ level: 'info', text: `Mobile users (${Math.round(mobileShare * 100)}% of traffic) add about ${Math.round(lastMileExtra)} ms of network latency on average and can widen p95/p99. Use HTTP caching, ETags and request batching to cut round trips.` });
    if (mobileShare > 0 && !tools.some((t) => /Auth/.test(t.item.group))) insights.push({ level: 'info', text: 'Mobile apps need token-based auth (OIDC with refresh tokens). Add Keycloak or a managed identity provider.' });
    if (mobileShare > 0 && !broker && !workers.length) insights.push({ level: 'info', text: 'Push notifications (APNs / FCM) and background sync usually need a broker plus a worker. Add both to decouple them from requests.' });
    insights.push({ level: 'info', text: 'Old app versions stay installed for months: version the API (/v1), keep it backward compatible, and add a minimum-version check.' });
  }
  const kinds = new Set(clients.map(kindOf));
  if (kinds.size > 1 && backs.length <= 1 && !fsApps.length) insights.push({ level: 'info', text: 'Web and native clients have different payload and release needs. Consider a backend-for-frontend: add a second backend (for example "mobile-bff") that aggregates calls for the apps.' });
  if (clients.length > 1 && st.team === 'solo') insights.push({ level: 'warn', text: `${clients.length} client apps for a solo developer: each platform multiplies testing and release work. A cross-platform framework (Flutter, React Native) or a PWA reduces that.` });

  // ---- reverse proxy, load balancing and full-stack instances
  for (const x of apps) {
    const h = hostOf(x);
    if (!h.prof.serverless && x.e.replicas > 1 && !balanced(x)) insights.push({ level: 'bad', text: `${x.label}: ${x.e.replicas} replicas on ${h.prof.name} but nothing load-balances them, so only one gets traffic. Add Nginx, Caddy or Traefik, or move to a host with a built-in load balancer.`, fix: proxies.length ? undefined : { label: 'Add Caddy', add: 'Caddy' } });
  }
  if (entryProxy && gwHost.prof.serverless) insights.push({ level: 'info', text: `${gwHost.prof.name} already provides edge routing and TLS; a self-managed ${entryProxy.item.name} in front adds a redundant hop.` });
  if (entryProxy && !gwHost.prof.serverless && entryProxy.e.replicas === 1 && apps.some((x) => x.e.replicas > 1)) insights.push({ level: 'warn', text: `${entryProxy.label} is a single instance in front of replicated apps, so it is the single point of failure. Run 2+ proxies behind a floating IP or the provider load balancer.` });
  if (entryProxy && /Traefik/.test(entryProxy.item.name) && serviceCount > 2) insights.push({ level: 'good', text: 'Traefik discovers containers and Kubernetes services automatically, which suits many replicas and services.' });
  if (entryProxy && /Caddy/.test(entryProxy.item.name) && st.team === 'solo') insights.push({ level: 'good', text: 'Caddy handles HTTPS certificates automatically, a good fit for a solo developer.' });
  if (!entryProxy && gateway && !gwHost.prof.serverless && !gwHost.prof.lb) insights.push({ level: 'info', text: `${gwHost.prof.name} has no built-in ingress. Without a reverse proxy the app terminates TLS itself and cannot spread load across replicas.`, fix: { label: 'Add Caddy', add: 'Caddy' } });
  if (fsApps.length > 1) {
    const list = fsApps.map((f) => `${f.label} ${Math.round(fsShare(f) * 100)}%`).join(', ');
    insights.push({ level: !entryProxy && hosts.size === 1 && !gwHost.prof.lb ? 'warn' : 'info', text: `${fsApps.length} full-stack apps split traffic (${list}). ${entryProxy ? `${entryProxy.label} routes by host or path.` : 'Routing between them needs a reverse proxy with host or path rules.'}` });
  }
  const STATEFUL = /Laravel|WordPress|Symfony|CodeIgniter|CakePHP|Phalcon|Django|Rails|Flask|Meteor|Streamlit/i;
  const hasObjectStore = sel('database').some((d) => /Object Storage/.test(d.item.group));
  for (const f of fsApps) {
    const inst = hostOf(f).prof.serverless ? 2 : f.e.replicas;
    if (inst <= 1 || !(STATEFUL.test(f.item.name) || ['PHP', 'Ruby'].includes(f.item.group))) continue;
    if (!caches.length) insights.push({ level: 'warn', text: `${f.label}: with ${inst > 2 ? 'several' : 'multiple'} instances, file or in-memory sessions and cache log users out between requests. Add Redis/Valkey as a shared session and cache store, or use sticky sessions.` });
    if (!hasObjectStore) insights.push({ level: 'info', text: `${f.label}: uploads written to one instance's disk are invisible to the others. Use shared object storage (MinIO, SeaweedFS) or a network volume.` });
    insights.push({ level: 'info', text: `${f.label}: run database migrations and the scheduler once per deploy, not once per instance, and move queue processing into Workers.` });
  }
  if (kind === 'realtime' && apps.some((x) => x.e.replicas > 1)) insights.push({ level: 'info', text: 'Realtime connections are long-lived: enable sticky sessions (cookie or IP affinity) at the proxy, or use a broker to fan messages out between instances.' });
  if (spofs.length) insights.push({ level: 'info', text: `Single points of failure: ${spofs.join(', ')}. Add replicas on more than one node to remove them.` });

  // ---------------------------------------------------------------- the working, with numbers
  const n0 = (n: number) => (n >= 100 ? Math.round(n).toLocaleString('en-US') : String(Math.round(n * 100) / 100));
  const steps: Step[] = [];
  if (st.traffic.mode === 'users') steps.push({ label: 'Busiest traffic', how: `${n0(st.traffic.dailyUsers)} users a day x ${st.traffic.actions} actions x ${st.traffic.requests} requests / 86,400 seconds x ${st.traffic.peak} for the peak`, value: `${n0(st.targetRps)} RPS` });
  if (gateway && rt) {
    const h = hostOf(gateway), n = effReplicas(gateway), cores = usefulCores(gateway, h.prof.cores), cpuMs = (work.get(h) ?? 0) * 1000;
    if (primary) steps.push({ label: 'One read', how: cacheSvc ? `${Math.round(hit * 100)}% from cache at ${n0(hitLat)} ms + ${Math.round((1 - hit) * 100)}% from the database at ${n0(dbRead + readHop)} ms` : `${n0(dbRead)} ms in the database + ${n0(readHop)} ms on the network`, value: `${r1(effectiveReadMs)} ms` });
    if (rt.rpsPerCore > 0) steps.push({ label: `${gateway.label} capacity`, how: `${n0(rt.rpsPerCore)} RPS per core${h.prof.speed !== 1 ? ` (CPU ${n0(h.prof.speed)}x the reference)` : ''} x ${n0(cores)} usable cores x ${n0(usl(n))} effective from ${n} replica${n === 1 ? '' : 's'}${callsOf(gateway) !== 1 ? ` / ${n0(callsOf(gateway))} calls per request` : ''}`, value: `${n0(appCap(gateway) / callsOf(gateway))} RPS` });
    if (cpuMs > 0) steps.push({ label: 'Server CPU limit', how: `${n0(h.pool)} core${h.pool === 1 ? '' : 's'} / ${n0(cpuMs)} ms of CPU per request, for everything on ${h.prof.name}`, value: `${n0((h.pool * 1000) / cpuMs)} RPS` });
    steps.push({ label: 'System capacity', how: `The lowest of ${caps.length} limit${caps.length === 1 ? '' : 's'}: ${bottle.label}`, value: `${n0(rps)} RPS` });
    steps.push({ label: 'Busy at your load', how: `${n0(st.targetRps)} RPS / ${n0(rps)} RPS`, value: `${n0(targetUtil * 100)}%` });
    if (worstWait) steps.push({ label: 'Queueing at your load', how: overloaded ? 'Requests arrive faster than they can be handled, so the queue never empties' : `${n0(worstWait.queued * 100)}% of requests wait at ${worstWait.label} (Erlang C, ${Math.max(1, Math.round(worstWait.servers))} parallel)`, value: overloaded ? 'no limit' : `${n0(meanWaitMs)} ms average` });
    steps.push({ label: 'p95', how: `Typical request ${r1(p50)} ms x ${n0(p95 / p50)} for slow ones (cache misses, pauses, network)`, value: `${r1(p95)} ms` });
    if (!overloaded) steps.push({ label: 'Requests in progress', how: `${n0(st.targetRps)} RPS x ${n0((p50 + meanWaitMs) / 1000)} s each (Little's law)`, value: n0((st.targetRps * (p50 + meanWaitMs)) / 1000) });
    steps.push({ label: 'Uptime', how: `Chance that all ${series.length} parts and ${used.size} host${used.size === 1 ? '' : 's'} on the path work at once`, value: `${(avail * 100).toFixed(2)}%` });
  }

  return {
    ready: !empty, grade: empty ? '-' : grade,
    ttfb: r1(ttfb), p50: r1(p50), p95: r1(p95), p99: r1(p99), p95AtTarget, rps, coldStartMs: Math.round(coldStartMs),
    bundleKb: Math.round(bundleKb), lcp: Math.round(lcp), costLo: Math.round(costLo), costHi: Math.round(costHi), egressUsd,
    stages: [
      { key: 'dns', label: 'DNS / TLS', ms: r1(dnsTls) },
      { key: 'edge', label: 'Edge / CDN', ms: r1(edgeCdn) },
      { key: 'proxy', label: 'Reverse proxy', ms: r1(proxyMs) },
      { key: 'app', label: 'App Runtime', ms: r1(appMs) },
      { key: 'svc', label: 'Service calls', ms: r1(svcMs) },
      { key: 'cache', label: 'Cache Check', ms: r1(cacheStage) },
      { key: 'db', label: 'DB / Broker', ms: r1(dbStage) },
      { key: 'ser', label: 'Serialization', ms: r1(serStage) },
      hasWeb ? { key: 'lcp', label: 'Browser LCP', ms: Math.max(0, Math.round(lcp - ttfb)) } : { key: 'lcp', label: 'App screen render', ms: Math.round(nativeRender) },
    ],
    curve, threshold: st.goals.p95 ?? wl.threshold, saturationUsers: Math.round(saturationUsers),
    effectiveReadMs: r1(effectiveReadMs), writeAckMs: r1(writeAckMs),
    mvpDays, mvpWeeks: Math.round((mvpDays / 5) * 10) / 10, dx, complexity,
    ramMb: Math.round(totalRam), ramBudgetMb: totalBudget, dockerServices: containers,
    services, hosts: hostRows, bottleneck: bottle.label, targetUtil, overloaded, steps, availability: avail, downtimeMinPerYear, spofs,
    serviceCount, chainDepth, insights,
    hasWeb, appReadyMs: nativeShare > 0 ? Math.round(ttfb + nativeRender) : 0, mobileShare,
    clients: clientRows, endpoints,
  };
}

/** Replica and node counts that keep every component at or under 70% at the target load. */
export function suggest(st: StackState): { replicas: Record<string, number>; nodes: Record<string, number> } {
  const r = compute(st);
  const replicas: Record<string, number> = {};
  for (const s of r.services) if (!s.autoscaled) replicas[s.uid] = Math.max(s.replicas, s.needReplicas);
  const next: StackState = { ...st, slots: Object.fromEntries(SLOTS.map((d) => [d.id, st.slots[d.id].map((e) => ({ ...e, replicas: replicas[e.uid] ?? e.replicas }))])) as StackState['slots'] };
  const after = compute(next);
  const nodes: Record<string, number> = {};
  for (const h of after.hosts) if (!h.serverless) nodes[h.uid] = Math.max(h.nodes, h.nodesNeeded);
  return { replicas, nodes };
}
