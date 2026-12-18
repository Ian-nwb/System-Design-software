<script lang="ts">
  import { app } from '../lib/store.svelte';
  const W = 350, H = 170, L = 38, R = 8, T = 8, B = 24;
  const r = $derived(app.result);
  // cap the axis so one collapsed point cannot flatten the rest of the curve
  const maxY = $derived.by(() => {
    const raw = Math.min(Math.max(r.threshold * 1.15, ...r.curve.map((c) => c.p95)), r.threshold * 5);
    const mag = 10 ** Math.floor(Math.log10(raw));
    return Math.ceil(raw / mag / 2) * mag * 2;
  });
  // log-ish x so the 10..10,000 steps spread evenly
  const x = (i: number) => L + (i / (r.curve.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - Math.min(v, maxY) / maxY) * (H - T - B);
  const path = $derived(r.curve.map((c, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(c.p95).toFixed(1)}`).join(' '));
  const ticks = $derived([0, 0.5, 1].map((t) => maxY * t));
  const clipped = $derived(r.curve.some((c) => c.p95 > maxY));
</script>

<section aria-label="Concurrency load curve" class="card p-4">
  <div class="mb-2 flex items-baseline justify-between gap-3">
    <h2 class="text-[15px] font-semibold">p95 latency vs concurrent users</h2>
    <span class="num shrink-0 text-xs text-dim">saturates ~{r.saturationUsers.toLocaleString('en-US')}</span>
  </div>
  <svg viewBox="0 0 {W} {H}" class="w-full" role="img" aria-label="Line chart of p95 latency against concurrent users">
    {#each ticks as t (t)}
      <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#262626" stroke-width="1" />
      <text x={L - 5} y={y(t) + 3} text-anchor="end" fill="#737373" font-size="9" font-family="ui-monospace, monospace">{t}</text>
    {/each}
    <line x1={L} x2={W - R} y1={y(r.threshold)} y2={y(r.threshold)} stroke="#fafafa" stroke-width="1" stroke-dasharray="4 3" opacity="0.6" />
    <text x={W - R} y={y(r.threshold) - 3} text-anchor="end" fill="#a3a3a3" font-size="9" font-family="ui-monospace, monospace">limit {r.threshold} ms</text>
    {#if r.ready}
      <path d={path} fill="none" stroke="#fafafa" stroke-width="1.75" stroke-linejoin="round" />
      {#each r.curve as c, i (c.users)}
        <circle cx={x(i)} cy={y(c.p95)} r="2.5" fill={c.p95 > r.threshold ? '#0a0a0a' : '#fafafa'} stroke="#fafafa" stroke-width="1.25"><title>{c.users.toLocaleString('en-US')} users: {c.p95} ms</title></circle>
      {/each}
    {/if}
    {#each r.curve as c, i (c.users)}
      <text x={x(i)} y={H - 8} text-anchor="middle" fill="#737373" font-size="9" font-family="ui-monospace, monospace">{c.users >= 1000 ? c.users / 1000 + 'k' : c.users}</text>
    {/each}
  </svg>
  <p class="hint mt-2">Hollow points exceed the limit.{clipped ? ' Values above the chart top are clipped.' : ''}</p>
</section>
