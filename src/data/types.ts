export type SlotId =
  | 'frontend' | 'fullstack' | 'backend' | 'workers' | 'cache'
  | 'database' | 'search' | 'broker' | 'tools' | 'hosting' | 'proxy';

export interface SlotDef { id: SlotId; label: string; multi: boolean }

export const SLOTS: SlotDef[] = [
  { id: 'frontend', label: 'Frontend / Client', multi: true },
  { id: 'proxy', label: 'Reverse Proxy / Ingress', multi: true },
  { id: 'fullstack', label: 'Full-Stack / Meta', multi: true },
  { id: 'backend', label: 'Backend API / Services', multi: true },
  { id: 'workers', label: 'Workers / Scripts', multi: true },
  { id: 'cache', label: 'Cache', multi: true },
  { id: 'database', label: 'Database / Storage', multi: true },
  { id: 'search', label: 'Search', multi: true },
  { id: 'broker', label: 'Message Broker / Workflow', multi: true },
  { id: 'tools', label: 'Auth / DevTools / Admin UI', multi: true },
  { id: 'hosting', label: 'Hosting providers', multi: true },
];

export interface RuntimeProfile {
  baseMs: number;          // handler overhead for a trivial request
  rpsPerCore: number;
  coldStartMs: number;
  ramMb: number;
  concurrencyEfficiency: number; // 0..1, how flat latency stays under load
  saturationPoint: number; // concurrent users on one node before queueing
  verbosity: number;       // dev-time multiplier (1 = baseline)
  dx: number;              // 1..10
  wasmEdge: boolean;       // can run on V8 isolate / Wasm edge hosts
}

export interface ClientProfile { bundleKb: number; renderMs: number }

export interface ServiceProfile {
  readMs: number;
  writeMs: number;
  ramMb: number;
  setupDays: number;
  dx: number;
  maxQps: number;
  embedded?: boolean;      // no network hop (in-process / file)
  managed?: boolean;       // vendor-hosted, SDK client + env vars, no container
  costLo: number;
  costHi: number;
  scaleToZero?: boolean;
  dockerServices: number;
}

export interface CatalogItem {
  id: string;
  name: string;
  group: string;           // language or category
  kind: 'lang' | 'svc' | 'admin';
  role: string;            // backend, frontend, cache, relational, ...
  slot: SlotId;
  experimental: boolean;
  runtime?: RuntimeProfile;
  client?: ClientProfile;
  svc?: ServiceProfile;
  adminFor?: string[];
}

/** Hardware the user describes instead of taking the stock size */
export type HostKind = 'serverless' | 'paas' | 'containers' | 'vps' | 'metal';
export interface Hardware { kind?: Exclude<HostKind, 'serverless'>; cores: number; ghz: number; ipc: number; smt: boolean; ramGb: number; cost: number }

export interface HostProfile {
  id: string;
  kind: HostKind;
  name: string;
  rttMs: number;           // DNS + TLS + first byte to the edge/region
  edge: boolean;
  serverless: boolean;
  scale: number;           // horizontal autoscale factor
  cores: number;           // usable cores per node, in full-core units
  speed: number;           // single-core speed relative to the reference vCPU (1 = 3.0 GHz, 2017-era server)
  dataScale: number;       // how much more a database can do here than on the stock machine
  ramBudgetMb: number;     // typical single-node budget for co-located services
  tier: string;
  costLo: number;          // per node per month (serverless: total)
  costHi: number;
  devOps: number;          // extra setup days
  defaultTopology: Topology;
  defaultNodes: number;
  maxNodes: number;
  lb: boolean;             // platform load-balances replicas for you (managed platforms, ALB, ingress)
}

export type PresetWorkload = 'crud' | 'read' | 'write' | 'search' | 'realtime';
export type Workload = PresetWorkload | 'custom';
export type Network = 'mix' | 'wifi' | '5g' | '4g' | '3g';
export type Team = 'solo' | 'small' | 'senior';
export type Topology = 'same' | 'cross' | 'edge';
