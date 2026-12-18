import { clientKind, itemById } from '../data/catalog';
import { hostProfile } from '../data/hosting';
import { DEFAULT_SHARE, type Entry, type Result, type StackState } from './engine';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}\u2026` : s);
const W = 168, H = 62, GX = 22, GY = 58, PAD = 24, LANE = 20;

interface Node { id: string; title: string; sub: string; util?: number; main?: boolean; row: number; x: number; y: number }
interface Edge { from: string; to: string; label?: string; dashed?: boolean }
export interface Diagram { svg: string; width: number; height: number; nodes: number; aside: string[] }

/** Top-down picture of how a request travels: clients, proxy, apps, services and data, background work. */
export function diagram(st: StackState, r: Result): Diagram {
  const nodes: Node[] = [], edges: Edge[] = [];
  const s = st.slots, hosts = s.hosting;
  const name = (e: Entry) => e.name?.trim() || itemById.get(e.id)?.name || e.id;
  const row = new Map(r.services.map((x) => [x.uid, x]));
  const put = (e: Entry, at: number, note: string, main = false) => {
    const svc = row.get(e.uid), host = hosts.find((h) => h.uid === e.host) ?? hosts[0];
    const managed = itemById.get(e.id)?.svc?.managed;
    const where = !svc && itemById.get(e.id)?.client && !itemById.get(e.id)?.svc && at === 0 ? '' : managed ? 'managed' : hosts.length > 1 && host ? cut(hostProfile(host.id, host.hw)!.name.replace(/ \(.*/, ''), 14) : '';
    nodes.push({ id: e.uid, title: name(e), sub: [note, e.replicas > 1 && !svc?.autoscaled ? `x${e.replicas}` : '', where].filter(Boolean).join(', '), util: svc && r.ready ? svc.util : undefined, main, row: at, x: 0, y: 0 });
  };
  const link = (from: string | undefined, to: string | undefined, label?: string, dashed = false) => { if (from && to && from !== to) edges.push({ from, to, label, dashed }); };

  const [main, ...others] = s.backend;
  const pub = others.filter((e) => e.mode === 'public'), called = others.filter((e) => e.mode === 'sync' || e.mode === 'parallel'), jobs = others.filter((e) => e.mode === 'async');
  const isData = (e: Entry) => !/Object Storage/.test(itemById.get(e.id)?.group ?? '');
  const auth = s.tools.filter((e) => /Auth/.test(itemById.get(e.id)?.group ?? ''));
  const weight = s.frontend.reduce((n, e) => n + e.calls, 0);

  for (const e of s.frontend) put(e, 0, s.frontend.length > 1 ? `${Math.round((e.calls / weight) * 100)}% of users` : clientKind(itemById.get(e.id)!) === 'mobile' ? 'mobile app' : 'web app');
  if (!s.frontend.length && (main || s.fullstack.length)) nodes.push({ id: 'users', title: 'Users', sub: 'browsers and apps', row: 0, x: 0, y: 0 });
  for (const e of s.proxy) put(e, 1, 'reverse proxy');
  for (const e of s.fullstack) put(e, 2, 'full-stack');
  if (main) put(main, 3, others.length ? 'main backend' : 'backend', others.length > 0);
  for (const e of pub) put(e, 3, 'own traffic');
  for (const e of called) put(e, 4, 'service');
  for (const e of s.cache) put(e, 4, 'cache');
  for (const e of s.database) put(e, 4, isData(e) ? 'database' : 'file storage');
  for (const e of s.search) put(e, 4, 'search');
  for (const e of s.broker) put(e, 4, 'queue');
  for (const e of auth) put(e, 4, 'sign-in');
  for (const e of jobs) put(e, 5, 'background');
  for (const e of s.workers) put(e, 5, 'worker');

  const sources = s.frontend.length ? s.frontend.map((e) => e.uid) : nodes.some((n) => n.id === 'users') ? ['users'] : [];
  const proxy = s.proxy[0]?.uid, core = main?.uid;
  // browsers load full-stack apps; native apps talk to the API directly
  const isMobile = (id: string) => { const e = s.frontend.find((x) => x.uid === id); return !!e && clientKind(itemById.get(e.id)!) === 'mobile'; };
  const entry = (native: boolean) => (s.fullstack.length && !(native && core) ? s.fullstack.map((e) => e.uid) : core ? [core] : []);
  if (proxy) {
    for (const c of sources) link(c, proxy);
    for (const t of new Set(sources.flatMap((c) => entry(isMobile(c))))) link(proxy, t);
    for (const e of pub) link(proxy, e.uid, `${Math.round((e.share ?? DEFAULT_SHARE) * 100)}%`);
  } else for (const c of sources) { for (const t of entry(isMobile(c))) link(c, t); for (const e of pub) link(c, e.uid, `${Math.round((e.share ?? DEFAULT_SHARE) * 100)}%`); }
  if (core) for (const e of s.fullstack) link(e.uid, core);
  const apps = core ? [core] : s.fullstack.length ? s.fullstack.map((e) => e.uid) : [];
  for (const a of apps) {
    for (const e of called) link(a, e.uid, e.calls === 1 ? (e.mode === 'parallel' ? 'parallel' : undefined) : `x${e.calls}`);
    for (const e of [...s.cache, ...s.database, ...s.search, ...auth]) link(a, e.uid);
    for (const e of s.broker) link(a, e.uid, undefined, true);
  }
  for (const e of pub) link(e.uid, s.database.find(isData)?.uid);
  for (const e of [...jobs, ...s.workers]) for (const from of s.broker.length ? [s.broker[0].uid] : apps) link(from, e.uid, e.calls === 1 ? 'jobs' : `x${e.calls} jobs`, true);

  // ---- layout: one line per layer, empty layers removed, each line centred
  const used = [...new Set(nodes.map((n) => n.row))].sort((a, b) => a - b);
  const lines = used.map((k) => nodes.filter((n) => n.row === k));
  const inner = Math.max(W, ...lines.map((l) => l.length * (W + GX) - GX));
  const levelOf = (id: string) => used.indexOf(nodes.find((n) => n.id === id)!.row);
  // links that skip a layer run down the side, so they never pass behind a box they have nothing to do with
  const long = edges.filter((e) => levelOf(e.to) - levelOf(e.from) > 1);
  const side = long.length * LANE;
  const width = inner + PAD * 2 + side, height = lines.length * (H + GY) - GY + PAD * 2;
  lines.forEach((l, i) => l.forEach((n, j) => { n.x = PAD + (inner - (l.length * (W + GX) - GX)) / 2 + j * (W + GX); n.y = PAD + i * (H + GY); }));
  const at = new Map(nodes.map((n) => [n.id, n]));

  const font = `font-family="Inter, system-ui, sans-serif"`;
  const line = edges.map((e) => {
    const a = at.get(e.from)!, b = at.get(e.to)!;
    const outs = edges.filter((x) => x.from === e.from), ins = edges.filter((x) => x.to === e.to);
    const x1 = a.x + (W * (outs.indexOf(e) + 1)) / (outs.length + 1), x2 = b.x + (W * (ins.indexOf(e) + 1)) / (ins.length + 1);
    const y1 = a.y + H, y2 = b.y - 5, k = long.indexOf(e);
    const bend = GY / 2 - 6;
    const lane = PAD + inner + (k + 0.5) * LANE;
    const d = k < 0 ? `M${x1} ${y1}C${x1} ${y1 + bend} ${x2} ${y2 - bend} ${x2} ${y2}` : `M${x1} ${y1}C${x1} ${y1 + bend} ${lane} ${y1} ${lane} ${y1 + bend + 6}L${lane} ${y2 - bend - 6}C${lane} ${y2} ${x2} ${y2 - bend} ${x2} ${y2}`;
    const tag = e.label ? `<rect x="${x2 - e.label.length * 3.2 - 5}" y="${y2 - 21}" width="${e.label.length * 6.4 + 10}" height="15" rx="4" fill="#0a0a0a"/><text x="${x2}" y="${y2 - 10}" text-anchor="middle" font-size="11" fill="#a3a3a3" ${font}>${esc(e.label)}</text>` : '';
    return { path: `<path d="${d}" fill="none" stroke="#737373" stroke-width="1.4"${e.dashed ? ' stroke-dasharray="5 4"' : ''} marker-end="url(#arrow)"/>`, tag };
  });
  const tone = (u?: number) => (u === undefined || u <= 0.7 ? '#404040' : u > 1 ? '#f87171' : '#fcd34d');
  const box = nodes.map((n) => {
    const u = n.util === undefined ? '' : n.util > 0 && n.util < 0.01 ? '<1%' : `${Math.round(n.util * 100)}%`;
    return `<g><title>${esc(n.title)}${u ? `: ${esc(u)} busy at the target load` : ''}</title><rect x="${n.x}" y="${n.y}" width="${W}" height="${H}" rx="9" fill="#141414" stroke="${n.main && (n.util ?? 0) <= 0.7 ? '#fafafa' : tone(n.util)}" stroke-width="${n.main || (n.util ?? 0) > 0.7 ? 1.8 : 1.2}"/>`
      + `<text x="${n.x + 12}" y="${n.y + 26}" font-size="13" font-weight="600" fill="#fafafa" ${font}>${esc(cut(n.title, 21))}</text>`
      + `<text x="${n.x + 12}" y="${n.y + 45}" font-size="11" fill="#a3a3a3" ${font}>${esc(cut(n.sub, u ? 20 : 26))}</text>`
      + (u ? `<text x="${n.x + W - 12}" y="${n.y + 45}" text-anchor="end" font-size="11" fill="${(n.util ?? 0) > 0.7 ? tone(n.util) : '#a3a3a3'}" ${font}>${esc(u)}</text>` : '') + '</g>';
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Architecture diagram"><defs><marker id="arrow" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="#a3a3a3"/></marker></defs><rect width="${width}" height="${height}" fill="#0a0a0a"/>${line.map((l) => l.path).join('')}${box.join('')}${line.map((l) => l.tag).join('')}</svg>`;
  return { svg, width, height, nodes: nodes.length, aside: s.tools.filter((e) => !auth.includes(e)).map(name) };
}
