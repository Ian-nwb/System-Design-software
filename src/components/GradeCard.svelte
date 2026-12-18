<script lang="ts">
  import { money, type Metric } from '../lib/range';
  import { app } from '../lib/store.svelte';
  const r = $derived(app.result);
  const fmt = (n: number) => n.toLocaleString('en-US');
  // round outwards to two figures: more digits would claim precision the range does not have
  const two = (n: number, up: boolean) => { if (n <= 0) return 0; const m = 10 ** (Math.floor(Math.log10(n)) - 1); return +((up ? Math.ceil(n / m - 1e-9) : Math.floor(n / m + 1e-9)) * m).toPrecision(2); };
  const span = (k: Metric) => { const [lo, hi] = app.range[k]; return `likely ${fmt(two(lo, false))} to ${fmt(two(hi, true))}`; };
  const atTarget = $derived(r.overloaded ? 'cannot keep up' : app.range.p95AtTarget[1] >= 60_000 ? 'could overload' : span('p95AtTarget'));
  const verdict = { pass: ['Met', 'text-emerald-300'], risk: ['At risk', 'text-amber-300'], miss: ['Missed', 'text-red-400'] } as const;
  const cells = $derived<[string, string, string][]>(!r.ready && !r.lcp ? [] : [
    ...(r.ready ? [
      ['p50 (typical)', `${r.p50} ms`, span('p50')], ['p95 (slow)', `${r.p95} ms`, span('p95')],
      [`p95 at ${fmt(app.targetRps)} RPS`, r.overloaded ? 'Overloaded' : `${r.p95AtTarget} ms`, atTarget], ['p99 (slowest)', `${r.p99} ms`, span('p99')],
      ['Capacity', `${fmt(r.rps)} RPS`, span('rps')], ['TTFB', `${r.ttfb} ms`, span('ttfb')],
      ['Cold start', r.coldStartMs ? `${fmt(r.coldStartMs)} ms` : 'none', ''],
    ] as [string, string, string][] : []),
    r.hasWeb ? ['Page load (LCP)', `${fmt(r.lcp)} ms`, span('lcp')] : ['App screen ready', r.appReadyMs ? `${fmt(r.appReadyMs)} ms` : '-', r.appReadyMs ? span('appReadyMs') : ''],
  ]);
</script>

<section aria-label="Performance grade" class="card p-4">
  <div class="flex items-center gap-4">
    <div class="num flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-line-hi bg-bg text-5xl font-bold" aria-label="Grade {r.grade}">{r.grade}</div>
    <div class="min-w-0 space-y-1">
      <h2 class="text-[15px] font-semibold">Performance grade</h2>
      <p class="text-[13px] text-mute">Monthly cost <span class="num text-fg">{money(r)}</span></p>
      <p class="text-[13px] text-mute">Availability <span class="num text-fg">{(r.availability * 100).toFixed(2)}%</span> <span class="text-dim">/ {r.serviceCount || 0} service{r.serviceCount === 1 ? '' : 's'}</span></p>
    </div>
  </div>
  {#if app.goalRows.length}
    <ul class="mt-4 space-y-1.5 rounded-lg border border-line bg-bg p-3" aria-label="Goals">
      {#each app.goalRows as g (g.key)}
        <li class="flex items-baseline justify-between gap-3 text-[13px]"><span class="min-w-0">{g.label} <span class="text-dim">{g.actual} / limit {g.limit}</span></span><span class="shrink-0 font-medium {verdict[g.verdict][1]}">{verdict[g.verdict][0]}</span></li>
      {/each}
    </ul>
  {/if}
  <dl class="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
    {#each cells as [k, v, likely] (k)}
      <div class="bg-panel px-3 py-2.5"><dt class="text-xs text-dim">{k}</dt><dd class="num mt-0.5 text-[15px] text-fg">{v}</dd>{#if likely}<dd class="hint">{likely}</dd>{/if}</div>
    {/each}
  </dl>
  <p class="hint mt-3">Read {r.effectiveReadMs} ms, write ack {r.writeAckMs} ms.</p>
</section>
