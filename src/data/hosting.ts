import type { Hardware, HostKind, HostProfile } from './types';

export const HOST_KINDS: Record<HostKind, { label: string; about: string; good: string }> = {
  serverless: { label: 'Serverless', about: 'Your code runs only when a request arrives and the platform scales it. No server to size, but the first request after a quiet period is slower, and databases must live elsewhere.', good: 'uneven or low traffic, small teams.' },
  paas: { label: 'PaaS', about: 'You push code and the platform builds, runs and load-balances it. You pick an instance size. Costs more per core than a plain server.', good: 'getting live quickly without server work.' },
  containers: { label: 'Containers', about: 'You ship container images and an orchestrator spreads copies over several nodes, restarts them and balances traffic. The most moving parts to run.', good: 'many services, high uptime, larger teams.' },
  vps: { label: 'VPS', about: 'A rented virtual machine with a fixed number of shared CPU threads and memory. Cheap and simple, but you handle updates, backups and the reverse proxy.', good: 'most first products on a budget.' },
  metal: { label: 'Bare metal', about: 'A whole physical machine, rented or your own. The most CPU and memory for the money and no noisy neighbours, but you handle failures, and adding capacity takes longest.', good: 'steady heavy load, large databases, homelabs.' },
};
const KIND: Record<string, HostKind> = { fly: 'paas', railway: 'paas', render: 'paas', digitalocean: 'paas', 'aws-ec2': 'containers', 'gcp-gke': 'containers', 'azure-aks': 'containers', k8s: 'containers', hetzner: 'vps', custom: 'vps', homelab: 'metal' };

const H = (
  id: string, name: string, rttMs: number, edge: boolean, serverless: boolean, scale: number,
  cores: number, ramBudgetMb: number, tier: string, costLo: number, costHi: number, devOps: number,
  defaultTopology: HostProfile['defaultTopology'], defaultNodes = 1, maxNodes = 12,
): HostProfile => ({ id, kind: serverless ? 'serverless' : KIND[id], name, rttMs, edge, serverless, scale, cores, speed: 1, dataScale: 1, ramBudgetMb, tier, costLo, costHi, devOps, defaultTopology, defaultNodes, maxNodes, lb: serverless || !['hetzner', 'homelab', 'custom'].includes(id) });

export const HOSTS: HostProfile[] = [
  H('vercel', 'Vercel (Edge / Serverless)', 22, true, true, 40, 1, 1024, '1 GB function', 0, 60, 0.2, 'edge', 1, 1),
  H('cloudflare', 'Cloudflare Workers / Pages', 14, true, true, 100, 1, 128, '128 MB isolate', 0, 25, 0.3, 'edge', 1, 1),
  H('netlify', 'Netlify', 26, true, true, 20, 1, 1024, '1 GB function', 0, 40, 0.2, 'edge', 1, 1),
  H('fly', 'Fly.io', 24, true, false, 4, 1, 1024, '1 GB machine', 3, 45, 0.8, 'same'),
  H('railway', 'Railway', 30, false, false, 2, 2, 8192, '8 GB service', 5, 60, 0.4, 'same'),
  H('render', 'Render', 32, false, false, 2, 1, 2048, '2 GB instance', 7, 55, 0.4, 'same'),
  H('aws-ec2', 'AWS (EC2 / ECS Fargate)', 26, false, false, 6, 2, 8192, 'per node (2 vCPU / 8 GB)', 25, 130, 2.2, 'same', 2, 16),
  H('aws-lambda', 'AWS (Lambda + API Gateway)', 34, false, true, 100, 1, 1769, '1.7 GB function', 0, 120, 1.5, 'cross', 1, 1),
  H('digitalocean', 'DigitalOcean App Platform / Droplet', 28, false, false, 1.5, 2, 2048, '2 GB droplet', 12, 60, 1.0, 'same'),
  H('hetzner', 'Hetzner VPS (Bare / Docker Compose)', 18, false, false, 1, 2, 4096, '4 GB CX22', 5, 25, 1.6, 'same'),
  H('homelab', 'Self-Hosted Homelab (Linux Server / Mini PC)', 38, false, false, 1, 4, 16384, '16 GB mini PC', 0, 15, 2.5, 'same', 1, 3),
  H('gcp-run', 'Google Cloud Run', 28, true, true, 60, 1, 2048, '2 GB container', 0, 90, 0.8, 'cross', 1, 1),
  H('gcp-gke', 'Google Cloud (GCE / GKE Autopilot)', 24, false, false, 10, 4, 16384, 'per node (4 vCPU / 16 GB)', 55, 270, 3.5, 'same', 3, 24),
  H('azure-functions', 'Azure Functions / Container Apps', 32, false, true, 50, 1, 1536, '1.5 GB instance', 0, 110, 1.2, 'cross', 1, 1),
  H('azure-aks', 'Azure (App Service / AKS)', 26, false, false, 8, 2, 8192, 'per node (2 vCPU / 8 GB)', 30, 160, 3.0, 'same', 2, 24),
  H('k8s', 'Kubernetes (Managed EKS / GKE)', 22, false, false, 20, 4, 16384, 'per node (4 vCPU / 16 GB)', 50, 260, 5, 'same', 3, 24),
  H('custom', 'Custom Server (your own CPU)', 30, false, false, 1, 2, 4096, 'your hardware', 12, 12, 1.6, 'same', 1, 64),
];

export const hostById = (id: string) => HOSTS.find((h) => h.id === id);

/** Work done per clock cycle, relative to a 2017-era server core. Approximate. */
export const CPU_GENERATIONS: { label: string; ipc: number }[] = [
  { label: 'Small ARM board (Raspberry Pi 4)', ipc: 0.65 },
  { label: 'Older server or shared vCPU (2017)', ipc: 1 },
  { label: 'Recent server (2021 to 2023)', ipc: 1.3 },
  { label: 'Latest desktop or server (2024+)', ipc: 1.55 },
  { label: 'Apple silicon (M-series)', ipc: 1.9 },
];
const REF_GHZ = 3;
const SMT_GAIN = 1.25; // a second hardware thread adds about a quarter of a core, not a whole one

const OWN: Record<Exclude<HostKind, 'serverless'>, { name: string; nodes: number; devOps: number; lb: boolean; hw: Omit<Hardware, 'kind'> }> = {
  paas: { name: 'PaaS instance (your own size)', nodes: 1, devOps: 0.4, lb: true, hw: { cores: 1, ghz: 3, ipc: 1, smt: false, ramGb: 2, cost: 25 } },
  containers: { name: 'Container nodes (your own size)', nodes: 2, devOps: 3.5, lb: true, hw: { cores: 2, ghz: 3, ipc: 1, smt: false, ramGb: 8, cost: 50 } },
  vps: { name: 'VPS (your own size)', nodes: 1, devOps: 1.6, lb: false, hw: { cores: 2, ghz: 3, ipc: 1, smt: false, ramGb: 4, cost: 12 } },
  metal: { name: 'Bare metal server (your own size)', nodes: 1, devOps: 3, lb: false, hw: { cores: 8, ghz: 3.5, ipc: 1.3, smt: true, ramGb: 64, cost: 70 } },
};
export const ownServer = (kind: keyof typeof OWN) => ({ replicas: OWN[kind].nodes, hw: { kind, ...OWN[kind].hw } as Hardware });

export const defaultHardware = (p: HostProfile): Hardware => p.id === 'custom' ? ownServer('vps').hw : ({ cores: p.cores, ghz: REF_GHZ, ipc: 1, smt: false, ramGb: p.ramBudgetMb / 1024, cost: Math.round((p.costLo + p.costHi) / 2) });
export const coreSpeed = (hw: Hardware) => (hw.ghz / REF_GHZ) * hw.ipc;

/** The stock profile, or the same host with the user's own hardware in it. */
export function hostProfile(id: string, hw?: Hardware): HostProfile | undefined {
  const p = hostById(id);
  if (!p || !hw || p.serverless) return p;
  const cores = hw.cores * (hw.smt ? SMT_GAIN : 1), speed = coreSpeed(hw);
  const own = id === 'custom' ? OWN[hw.kind ?? 'vps'] : undefined;
  return { ...p, ...(own && { name: own.name, kind: hw.kind ?? 'vps', devOps: own.devOps, lb: own.lb }), cores, speed, dataScale: speed * (cores / p.cores) ** 0.8, ramBudgetMb: Math.round(hw.ramGb * 1024), costLo: hw.cost, costHi: hw.cost, tier: `${hw.cores} core${hw.cores === 1 ? '' : 's'} at ${hw.ghz} GHz, ${hw.ramGb} GB` };
}
