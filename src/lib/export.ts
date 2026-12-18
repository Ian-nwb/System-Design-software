import { clientKind, itemById } from '../data/catalog';
import { hostProfile } from '../data/hosting';
import { recipeFor } from '../data/images';
import { SLOTS, type CatalogItem } from '../data/types';
import { DEFAULT_SHARE, workloadOf, type Entry, type Result, type StackState } from './engine';

const nameOf = (e: Entry) => e.name?.trim() || itemById.get(e.id)?.name || hostProfile(e.id, e.hw)?.name || e.id;
const hostName = (st: StackState, e: Entry) => {
  const h = st.slots.hosting.find((x) => x.uid === e.host) ?? st.slots.hosting[0];
  return h ? hostProfile(h.id, h.hw)?.name ?? '' : '';
};
/** main = first backend; public = reachable from outside; internal = only called by the main backend or a queue */
const roleOf = (st: StackState, e: Entry) => (st.slots.backend[0]?.uid === e.uid ? 'main' : e.mode === 'public' ? 'public' : 'internal');
const detail = (st: StackState, slot: string, e: Entry) => {
  const bits: string[] = [];
  if (e.replicas > 1) bits.push(slot === 'hosting' ? `${e.replicas} nodes` : `x${e.replicas}`);
  if (e.hw) bits.push(`${e.hw.cores} core${e.hw.cores === 1 ? '' : 's'} at ${e.hw.ghz} GHz, ${e.hw.ramGb} GB`);
  const role = slot === 'backend' ? roleOf(st, e) : '';
  if (role === 'main' && st.slots.backend.length > 1) bits.push('main');
  if (role === 'public') bits.push(`own traffic, ${Math.round((e.share ?? DEFAULT_SHARE) * 100)}%`);
  if (role === 'internal' || slot === 'workers') if (e.calls !== 1) bits.push(`${e.calls} calls/req`);
  if (slot === 'frontend' && itemById.get(e.id)) bits.push(clientKind(itemById.get(e.id)!));
  if (slot === 'frontend' && st.slots.frontend.length > 1) bits.push(`weight ${e.calls}`);
  if (role === 'internal' && e.mode !== 'sync') bits.push(e.mode);
  if (slot !== 'hosting' && slot !== 'frontend' && st.slots.hosting.length > 1 && hostName(st, e)) bits.push(`on ${hostName(st, e)}`);
  return bits.length ? ` (${bits.join(', ')})` : '';
};

export function toJSON(st: StackState, r: Result): string {
  return JSON.stringify({
    stack: Object.fromEntries(SLOTS.map((s) => [s.id, st.slots[s.id].map((e) => ({
      name: nameOf(e), component: itemById.get(e.id)?.name ?? hostProfile(e.id, e.hw)?.name ?? e.id, ...(s.id === 'hosting' ? { type: hostProfile(e.id, e.hw)?.kind } : {}), replicas: e.replicas, ...(e.hw ? { hardware: e.hw } : {}),
      ...(s.id === 'workers' ? { callsPerRequest: e.calls } : {}),
      ...(s.id === 'backend' ? { role: roleOf(st, e), ...(roleOf(st, e) === 'internal' ? { callsPerRequest: e.calls, mode: e.mode } : roleOf(st, e) === 'public' ? { trafficShare: e.share ?? DEFAULT_SHARE } : {}) } : {}),
      ...(s.id === 'frontend' ? { clientKind: itemById.get(e.id) ? clientKind(itemById.get(e.id)!) : 'web', userWeight: e.calls } : {}),
      ...(s.id !== 'hosting' && s.id !== 'frontend' && st.slots.hosting.length ? { host: hostName(st, e) } : {}),
    }))])),
    controls: { workload: st.workload, ...(st.workload === 'custom' ? { customWorkload: st.custom } : {}), ...(st.traffic.mode === 'users' ? { traffic: st.traffic } : {}), goals: st.goals, cacheHitRate: st.hitRate, team: st.team, topology: st.topology, network: st.network, targetRps: st.targetRps },
    estimates: {
      grade: r.grade, ttfbMs: r.ttfb, p50Ms: r.p50, p95Ms: r.p95, p99Ms: r.p99, p95AtTargetMs: r.p95AtTarget, rps: r.rps, coldStartMs: r.coldStartMs,
      bundleKb: r.bundleKb, lcpMs: r.lcp, monthlyCostUsd: [r.costLo, r.costHi], egressUsdPerMonth: r.egressUsd, mvpDays: r.mvpDays, ramMb: r.ramMb, containers: r.dockerServices,
      availability: Number((r.availability * 100).toFixed(3)), downtimeMinutesPerYear: r.downtimeMinPerYear, bottleneck: r.bottleneck,
    },
    components: r.services.map((s) => ({ name: s.label, replicas: s.replicas, host: s.host, capacityRps: s.capRps, utilisationAtTarget: Number(s.util.toFixed(2)), replicasForSeventyPercent: s.needReplicas })),
    endpoints: r.endpoints.map(({ uid: _uid, ...e }) => e),
    clients: r.clients.map(({ uid: _uid, ...c }) => c),
    hosts: r.hosts, loadCurve: r.curve,
  }, null, 2);
}

export function toMarkdown(st: StackState, r: Result): string {
  const lines = ['# StackForge architecture', '', '## Stack', ''];
  for (const s of SLOTS) {
    const names = st.slots[s.id].map((e) => nameOf(e) + detail(st, s.id, e));
    lines.push(`- **${s.label}:** ${names.length ? names.join(', ') : '_none_'}`);
  }
  lines.push('', '## Controls', '', `- Workload: ${workloadOf(st).label}`, `- Target load: ${st.targetRps.toLocaleString('en-US')} RPS`, `- Cache hit rate: ${Math.round(st.hitRate * 100)}%`, `- Team: ${st.team}`, `- Topology: ${st.topology}`);
  lines.push('', '## Estimates', '', '| Metric | Value |', '| --- | --- |',
    `| Grade | ${r.grade} |`, `| TTFB | ${r.ttfb} ms |`, `| p50 / p95 / p99 | ${r.p50} / ${r.p95} / ${r.p99} ms |`, `| p95 at target load | ${r.p95AtTarget} ms |`, `| Capacity | ${r.rps.toLocaleString('en-US')} RPS (bottleneck: ${r.bottleneck || 'n/a'}) |`,
    `| Cold start | ${r.coldStartMs} ms |`, `| Bundle / LCP | ${r.bundleKb} KB / ${r.lcp} ms |`, `| Monthly cost | $${r.costLo}-$${r.costHi} |`,
    `| Availability | ${(r.availability * 100).toFixed(3)}% (~${r.downtimeMinPerYear} min/yr) |`,
    `| MVP build | ${r.mvpDays} days (${r.mvpWeeks} weeks) |`, `| RAM footprint | ${r.ramMb} MB |`, `| Containers | ${r.dockerServices} |`);
  if (r.endpoints.length > 1) lines.push('', '## Public endpoints', '', '| Service | Traffic | p50 / p95 / p99 | Uptime |', '| --- | --- | --- | --- |',
    ...r.endpoints.map((e) => `| ${e.label}${e.main ? ' (main)' : ''} | ${Math.round(e.share * 100)}% (${e.rps.toLocaleString('en-US')} RPS) | ${e.p50} / ${e.p95} / ${e.p99} ms | ${(e.availability * 100).toFixed(2)}% |`));
  if (r.clients.length) lines.push('', '## Clients', '', '| Client | Type | Users | JS / app size | Load | INP | Rating |', '| --- | --- | --- | --- | --- | --- | --- |',
    ...r.clients.map((c) => `| ${c.label} | ${c.mode} | ${Math.round(c.share * 100)}% | ${c.kind === 'web' ? `${c.jsKb} KB` : `${c.appMb} MB`} | ${c.loadMs} ms | ${c.kind === 'web' ? `${c.inpMs} ms` : 'n/a'} | ${c.rating} |`));
  if (r.services.length) lines.push('', '## Capacity at target load', '', '| Component | Host | Replicas | Capacity (RPS) | Utilisation | Replicas for 70% |', '| --- | --- | --- | --- | --- | --- |',
    ...r.services.map((s) => `| ${s.label} | ${s.host} | ${s.replicas} | ${s.capRps.toLocaleString('en-US')} | ${Math.round(s.util * 100)}% | ${s.needReplicas} |`));
  lines.push('', '## Latency vs concurrent users (p95)', '', '| Users | p95 (ms) |', '| --- | --- |', ...r.curve.map((c) => `| ${c.users.toLocaleString('en-US')} | ${c.p95} |`));
  if (r.insights.length) lines.push('', '## Notes', '', ...r.insights.map((i) => `- ${i.text}`));
  return lines.join('\n') + '\n';
}

const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28);

export function toCompose(st: StackState): string {
  const out: string[] = ['# Generated by StackForge', st.slots.hosting.length > 1 ? '# Multiple hosts selected: split this file per provider; placement is noted on each service.' : '', 'services:'].filter((l, i) => i !== 1 || l);
  const volumes = new Set<string>();
  const used = new Set<string>();
  const comments: string[] = [];
  const upstreams: string[] = [];
  const proxyKeys: string[] = [];
  let hostPort = 8080; // each published service needs its own host port
  const hasProxy = st.slots.proxy.length > 0;
  const uniq = (n: string) => { const b = key(n) || 'svc'; let k = b, i = 2; while (used.has(k)) k = `${b}-${i++}`; used.add(k); return k; };
  const place = (e: Entry) => (st.slots.hosting.length > 1 && hostName(st, e) ? [`    # placement: ${hostName(st, e)}`] : []);
  const scale = (e: Entry) => (e.replicas > 1 ? ['    deploy:', `      replicas: ${e.replicas}`] : []);

  for (const s of SLOTS) {
    for (const e of st.slots[s.id]) {
      const item: CatalogItem | undefined = itemById.get(e.id);
      if (!item) continue;
      if (s.id === 'backend' || s.id === 'fullstack' || s.id === 'workers') {
        const dir = s.id === 'backend' ? 'api' : s.id === 'fullstack' ? 'web' : 'worker';
        const k = uniq(e.name?.trim() || `${dir}-${item.name}`);
        const open = s.id === 'fullstack' || (s.id === 'backend' && roleOf(st, e) !== 'internal'); // internal services stay off the host and the proxy
        const publish = open && !hasProxy && e.replicas === 1;   // replicas cannot share a host port; the proxy publishes instead
        if (open) upstreams.push(`${k}:8080`);
        out.push(`  ${k}:`, `    build: ./${k}`, `    # ${item.name}: add a Dockerfile in ./${k}`, ...place(e), '    environment:', '      - PORT=8080',
          ...(s.id === 'workers' ? [] : publish ? ['    ports:', `      - "${hostPort++}:8080"`] : ['    expose:', '      - "8080"']), ...scale(e));
        continue;
      }
      if (s.id === 'frontend') { comments.push(clientKind(item) === 'web' ? `# ${nameOf(e)} (${item.name}): web build, served by the web/api container or a CDN` : `# ${nameOf(e)} (${item.name}): ${clientKind(item)} app, built and shipped outside Compose (app stores); it calls the API through the proxy`); continue; }
      if (item.svc?.managed) { comments.push(`# ${item.name}: managed service, set its SDK credentials in .env (no container)`); continue; }
      if (item.svc?.embedded) { comments.push(`# ${item.name}: embedded, runs in-process; mount a volume for its data file`); continue; }
      const rec = recipeFor(item.name);
      if (!rec) { comments.push(`# ${item.name}: no container recipe`); continue; }
      const k = uniq(item.name);
      out.push(`  ${k}:`, `    image: ${rec.image}`, ...place(e));
      if (rec.cmd) out.push(`    command: ${rec.cmd}`);
      if (rec.ports) out.push('    ports:', ...rec.ports.map((p) => `      - "${p}"`));
      if (rec.env) out.push('    environment:', ...rec.env.map((v) => `      - ${v}`));
      if (rec.volumes) { out.push('    volumes:', ...rec.volumes.map((v) => `      - ${v}`)); rec.volumes.forEach((v) => { if (!/^[./]/.test(v)) volumes.add(v.split(':')[0]); }); }
      out.push(...scale(e), '    restart: unless-stopped');
      if (s.id === 'proxy') proxyKeys.push(`# ${item.name} (${k}): route to %UP%`);
    }
  }
  if (out.length === 2) out.push('  {}');
  if (volumes.size) out.push('', 'volumes:', ...[...volumes].map((v) => `  ${v}:`));
  comments.push(...proxyKeys.map((c) => c.replace('%UP%', upstreams.join(', ') || 'your app containers')));
  if (comments.length) out.push('', ...comments);
  return out.join('\n') + '\n';
}

export function toLazystack(st: StackState): string {
  const parts = ['lazystack init my-app'];
  const add = (f: string, slot: keyof StackState['slots']) => st.slots[slot].forEach((e) => parts.push(`--${f} ${e.id}${e.replicas > 1 ? `:${e.replicas}` : ''}${e.name ? `@${e.name}` : ''}`));
  add('frontend', 'frontend'); add('fullstack', 'fullstack'); add('service', 'backend'); add('worker', 'workers');
  add('proxy', 'proxy'); add('db', 'database'); add('cache', 'cache'); add('search', 'search'); add('broker', 'broker'); add('tool', 'tools'); add('host', 'hosting');
  return '# Stubbed: lazystack is an optional external CLI; flags are templated from your stack (id:replicas@name).\n' + parts.join(' \\\n  ') + '\n';
}
