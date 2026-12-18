import { compute, type Noise, type Result, type StackState } from './engine';
import { normalQuantile } from './queueing';

/** How far off each kind of input can plausibly be: one standard deviation, on a log scale. Judgement calls, not measurements. */
const SPREAD = { cpu: 0.35, data: 0.35, cap: 0.4, net: 0.2, tail: 0.2, effort: 0.3 };
export const SAMPLES = 100;
export const money = (r: Result) => { const f = (n: number) => `$${n.toLocaleString('en-US')}`; return r.costLo === r.costHi ? f(r.costLo) : `${f(r.costLo)} to ${f(r.costHi)}`; };

function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
function prng(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Latin hypercube: every input gets its own seeded shuffle of evenly spread values. Seeding by component means the
// same component gets the same luck in two stacks, so a comparison only sees what differs between them.
const columns = new Map<string, number[]>();
function column(key: string, sigma: number): number[] {
  let col = columns.get(key);
  if (!col) {
    const rnd = prng(hash(key));
    col = Array.from({ length: SAMPLES }, (_, i) => Math.exp(sigma * normalQuantile((i + 0.5) / SAMPLES)));
    for (let i = SAMPLES - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [col[i], col[j]] = [col[j], col[i]]; }
    columns.set(key, col);
  }
  return col;
}
const noise = (i: number): Noise => ({
  cpu: (id) => column(`cpu:${id}`, SPREAD.cpu)[i], data: (id) => column(`data:${id}`, SPREAD.data)[i], cap: (id) => column(`cap:${id}`, SPREAD.cap)[i],
  net: column('net', SPREAD.net)[i], tail: column('tail', SPREAD.tail)[i], effort: column('effort', SPREAD.effort)[i],
});

const METRICS = {
  ttfb: (r: Result) => r.ttfb, p50: (r: Result) => r.p50, p95: (r: Result) => r.p95, p99: (r: Result) => r.p99, p95AtTarget: (r: Result) => r.p95AtTarget,
  rps: (r: Result) => r.rps, lcp: (r: Result) => r.lcp, appReadyMs: (r: Result) => r.appReadyMs, mvpDays: (r: Result) => r.mvpDays,
};
export type Metric = keyof typeof METRICS;
export type Range = [number, number];
const KEYS = Object.keys(METRICS) as Metric[];

export function sampleAll(st: StackState): Record<Metric, number[]> {
  const out = Object.fromEntries(KEYS.map((k) => [k, [] as number[]])) as Record<Metric, number[]>;
  for (let i = 0; i < SAMPLES; i++) { const r = compute(st, noise(i)); for (const k of KEYS) out[k].push(METRICS[k](r)); }
  return out;
}

/** The middle 80% of outcomes. Always contains the actual value, so the two never contradict each other. */
export function ranges(st: StackState, actual: Result): Record<Metric, Range> {
  const all = sampleAll(st);
  return Object.fromEntries(KEYS.map((k) => {
    const xs = all[k].sort((a, b) => a - b), v = METRICS[k](actual);
    return [k, [Math.min(v, xs[Math.floor(SAMPLES * 0.1)]), Math.max(v, xs[Math.ceil(SAMPLES * 0.9) - 1])]];
  })) as Record<Metric, Range>;
}

// ------------------------------------------------------------------ goals
export type Verdict = 'pass' | 'risk' | 'miss';
/** pass: even the high end fits. risk: the estimate fits, but the range crosses the limit. */
const judge = (value: number, hi: number, limit: number): Verdict => (hi <= limit ? 'pass' : value <= limit ? 'risk' : 'miss');
export interface GoalRow { key: string; label: string; limit: string; actual: string; verdict: Verdict }
export function checkGoals(st: StackState, r: Result, rg: Record<Metric, Range>): GoalRow[] {
  const g = st.goals, out: GoalRow[] = [];
  if (!r.ready) return out;
  if (g.cost) out.push({ key: 'cost', label: 'Monthly cost', limit: `$${g.cost}`, actual: money(r), verdict: judge(r.costLo, r.costHi, g.cost) });
  if (g.p95) out.push({ key: 'p95', label: 'p95 at your load', limit: `${g.p95} ms`, actual: r.overloaded ? 'overloaded' : `${r.p95AtTarget} ms`, verdict: r.overloaded ? 'miss' : judge(r.p95AtTarget, rg.p95AtTarget[1], g.p95) });
  if (g.weeks) out.push({ key: 'weeks', label: 'Build time', limit: `${g.weeks} weeks`, actual: `${r.mvpWeeks} weeks`, verdict: judge(r.mvpWeeks, rg.mvpDays[1] / 5, g.weeks) });
  return out;
}

// ------------------------------------------------------------------ comparison
export interface CompareRow { key: string; label: string; a: string; b: string; better: 'a' | 'b' | 'same' | 'close'; confidence: number }
export function compareStacks(a: StackState, b: StackState): CompareRow[] {
  const ra = compute(a), rb = compute(b), sa = sampleAll(a), sb = sampleAll(b);
  const fmt = (n: number) => n.toLocaleString('en-US');
  const sampled = (k: Metric, label: string, lowWins: boolean, show: (r: Result) => string): CompareRow => {
    const wins = sa[k].reduce((n, x, i) => n + (x === sb[k][i] ? 0.5 : (x < sb[k][i]) === lowWins ? 1 : 0), 0) / SAMPLES;
    const same = show(ra) === show(rb) || sa[k].every((x, i) => x === sb[k][i]); // no winner when both would print the same
    return { key: k, label, a: show(ra), b: show(rb), better: same ? 'same' : wins >= 0.8 ? 'a' : wins <= 0.2 ? 'b' : 'close', confidence: Math.max(wins, 1 - wins) };
  };
  const exact = (key: string, label: string, x: number, y: number, lowWins: boolean, show: (r: Result) => string): CompareRow =>
    ({ key, label, a: show(ra), b: show(rb), better: x === y ? 'same' : x < y === lowWins ? 'a' : 'b', confidence: 1 });
  const ms = (f: (r: Result) => number) => (r: Result) => (r.ready ? `${fmt(f(r))} ms` : '-');
  const rows = [
    sampled('p95', 'p95 latency', true, ms((r) => r.p95)),
    sampled('p95AtTarget', 'p95 at target load', true, (r) => (r.overloaded ? 'overloaded' : ms((x) => x.p95AtTarget)(r))),
    sampled('rps', 'Capacity', false, (r) => (r.ready ? `${fmt(r.rps)} RPS` : '-')),
    exact('cost', 'Monthly cost', ra.costLo + ra.costHi, rb.costLo + rb.costHi, true, (r) => `${money(r)}`),
    exact('uptime', 'Uptime', ra.availability, rb.availability, false, (r) => (r.ready ? `${(r.availability * 100).toFixed(2)}%` : '-')),
    sampled('mvpDays', 'Build time', true, (r) => `${r.mvpWeeks} weeks`),
    exact('ram', 'Memory', ra.ramMb, rb.ramMb, true, (r) => `${fmt(r.ramMb)} MB`),
  ];
  if (ra.lcp && rb.lcp) rows.splice(2, 0, sampled('lcp', 'Page load (LCP)', true, ms((r) => r.lcp)));
  // latency, capacity and uptime mean nothing until both stacks have a server side
  return ra.ready && rb.ready ? rows : rows.filter((r) => ['lcp', 'cost', 'mvpDays'].includes(r.key));
}
