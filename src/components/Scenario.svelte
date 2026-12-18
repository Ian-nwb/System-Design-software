<script lang="ts">
  import { NETWORKS, TEAM } from '../lib/engine';
  import type { Network, Team, Topology } from '../data/types';
  import { app } from '../lib/store.svelte';
  import GoalsPanel from './GoalsPanel.svelte';
  import Segmented from './Segmented.svelte';
  import TrafficInput from './TrafficInput.svelte';
  import WorkloadPicker from './WorkloadPicker.svelte';

  const topos = [
    { value: 'same', label: 'Same region', sub: 'VPC, ~1.5 ms hops' },
    { value: 'cross', label: 'Cross-region', sub: '~40 ms hops' },
    { value: 'edge', label: 'Edge', sub: '~10 ms to origin' },
  ] satisfies { value: Topology; label: string; sub: string }[];
  const teams = (Object.keys(TEAM) as Team[]).map((k) => ({ value: k, label: TEAM[k].label.replace(' (2-4)', '').replace(' Systems', ''), sub: k === 'small' ? '2-4 people' : k === 'solo' ? 'one developer' : 'systems experts' }));
  const networks = (Object.keys(NETWORKS) as Network[]).map((k) => ({ value: k, label: NETWORKS[k].label, sub: NETWORKS[k].sub }));
  const hasCache = $derived(app.slots.cache.length > 0);

</script>

<section class="card space-y-6 p-5" aria-label="Scenario">
  <div>
    <h2 class="mb-3 text-[15px] font-semibold">Scenario</h2>
    <WorkloadPicker />
  </div>

  <TrafficInput />

  <div>
    <p class="label mb-2">What your users are on</p>
    <div class="grid grid-cols-2 gap-2 @xl:grid-cols-5" role="radiogroup" aria-label="User network">
      {#each networks as n (n.value)}
        <button role="radio" aria-checked={app.network === n.value} onclick={() => (app.network = n.value)}
          class="rounded-lg border px-3 py-2 text-left transition {n.value === 'mix' ? 'col-span-2 @xl:col-span-1' : ''} {app.network === n.value ? 'border-fg bg-fg text-bg' : 'border-line bg-bg text-mute hover:border-line-hi hover:text-fg'}">
          <span class="block text-[13px] font-medium">{n.label}</span><span class="block text-[11px] {app.network === n.value ? 'text-bg/60' : 'text-dim'}">{n.sub}</span>
        </button>
      {/each}
    </div>
  </div>

    <div>
      <div class="mb-2 flex items-end justify-between">
        <label class="label" for="hit">Cache hit rate</label>
        <span class="num text-base font-semibold {hasCache ? 'text-fg' : 'text-dim'}">{Math.round(app.hitRate * 100)}%</span>
      </div>
      <input id="hit" type="range" min="0" max="95" step="1" disabled={!hasCache} value={Math.round(app.hitRate * 100)} oninput={(e) => (app.hitRate = +e.currentTarget.value / 100)} class="w-full accent-white disabled:opacity-30" />
      <p class="hint mt-1">{hasCache ? 'Share of reads served from cache.' : 'Add a cache component to enable this.'}</p>
    </div>

  <div class="grid gap-6">
    <div><p class="label mb-2">Team and experience</p><Segmented label="Team" options={teams} value={app.team} onchange={(v) => (app.team = v)} /></div>
    <div><p class="label mb-2">Distance between your servers</p><Segmented label="Topology" options={topos} value={app.topology} onchange={(v) => (app.topology = v)} /></div>
    <GoalsPanel />
  </div>
</section>
