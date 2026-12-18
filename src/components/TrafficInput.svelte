<script lang="ts">
  import { averageRps } from '../lib/engine';
  import { app } from '../lib/store.svelte';
  import NumberField from './NumberField.svelte';
  import Segmented from './Segmented.svelte';

  // log scale 1 .. 200,000 RPS so the slider is useful at both ends
  const MAX = Math.log10(200000);
  const toPos = (rps: number) => Math.round((Math.log10(Math.max(1, rps)) / MAX) * 1000);
  const fromPos = (p: number) => { const v = 10 ** ((p / 1000) * MAX); const step = Math.max(1, 10 ** Math.floor(Math.log10(v)) / 10); return Math.round(v / step) * step; };
  const setRps = (n: number) => (app.targetRps = Math.max(1, Math.min(10_000_000, Math.round(n))));
  const t = $derived(app.traffic);
  const avg = $derived(averageRps(t));
  const fmt = (n: number) => (n >= 10 ? Math.round(n).toLocaleString('en-US') : String(Math.round(n * 100) / 100));
</script>

<div>
  <p class="label mb-2">How much traffic do you expect?</p>
  <Segmented label="Traffic input" options={[{ value: 'users', label: 'I know my users' }, { value: 'rps', label: 'I know my RPS' }]} value={t.mode} onchange={(mode) => app.setTraffic({ mode })} />
  {#if t.mode === 'users'}
    <div class="mt-3 grid grid-cols-2 gap-3 @xl:grid-cols-4">
      <NumberField label="Users a day" value={t.dailyUsers} min={1} max={1e9} onchange={(n) => app.setTraffic({ dailyUsers: Math.round(n) })} />
      <NumberField label="Actions each" hint="Taps, page views, saves" value={t.actions} min={0.1} max={10000} onchange={(n) => app.setTraffic({ actions: n })} />
      <NumberField label="Requests per action" hint="Often 2 to 5" value={t.requests} min={0.1} max={1000} onchange={(n) => app.setTraffic({ requests: n })} />
      <NumberField label="Busiest time" unit="x average" hint="3 to 10 is common" value={t.peak} min={1} max={100} onchange={(n) => app.setTraffic({ peak: n })} />
    </div>
    <p class="mt-3 rounded-lg border border-line bg-bg px-3 py-2.5 text-[13px] text-mute">About <span class="num text-fg">{fmt(avg)}</span> requests per second on average, <span class="num font-semibold text-fg">{app.targetRps.toLocaleString('en-US')} RPS</span> at the busiest time. The estimates use the busiest time.</p>
  {:else}
    <div class="mt-3 flex items-center gap-4">
      <div class="min-w-0 flex-1">
        <input type="range" min="0" max="1000" value={toPos(app.targetRps)} oninput={(e) => setRps(fromPos(+e.currentTarget.value))} class="w-full accent-white" aria-label="Target load slider" />
        <div class="num mt-1 flex justify-between text-[11px] text-dim"><span>1</span><span>20</span><span>450</span><span>10k</span><span>200k</span></div>
      </div>
      <div class="flex shrink-0 items-baseline gap-1.5">
        <input type="number" min="1" max="10000000" value={app.targetRps} onchange={(e) => setRps(+e.currentTarget.value || 1)} aria-label="Target requests per second"
          class="num w-28 rounded-md border border-line-hi bg-bg px-2.5 py-1.5 text-right text-base font-semibold text-fg focus:border-fg focus:outline-none" />
        <span class="hint">RPS</span>
      </div>
    </div>
  {/if}
</div>
