<script lang="ts">
  import type { PresetWorkload } from '../data/types';
  import { WORKLOADS, workloadOf, type CustomWorkload } from '../lib/engine';
  import { app } from '../lib/store.svelte';
  import NumberField from './NumberField.svelte';

  const presets = Object.entries(WORKLOADS) as [PresetWorkload, (typeof WORKLOADS)[PresetWorkload]][];
  const custom = $derived(app.workload === 'custom');
  const wl = $derived(workloadOf(app.snapshot));
  const set = (p: Partial<CustomWorkload>) => (app.custom = { ...app.custom, ...p });
  const pill = (on: boolean) => `rounded-full border px-3.5 py-1.5 text-[13px] transition ${on ? 'border-fg bg-fg font-medium text-bg' : 'border-line-hi text-mute hover:border-fg hover:text-fg'}`;
</script>

<div>
  <p class="label mb-2">What does your app mostly do?</p>
  <div class="flex flex-wrap gap-2">
    {#each presets as [id, w] (id)}<button aria-pressed={app.workload === id} onclick={() => (app.workload = id)} class={pill(app.workload === id)}>{w.label}</button>{/each}
    <button aria-pressed={custom} onclick={() => app.useCustom()} class={pill(custom)}>Custom</button>
  </div>
  <p class="mt-2.5 text-[13px] text-mute">{custom ? `Your own numbers, starting from ${WORKLOADS[app.custom.base].label}.` : wl.about}</p>
  {#if custom}
    <div class="mt-3 rounded-lg border border-line bg-bg p-3.5">
      <div class="flex items-baseline justify-between"><label class="label" for="read-share">Requests that only read</label><span class="num text-[13px]">{Math.round(app.custom.read * 100)}% read, {100 - Math.round(app.custom.read * 100)}% write</span></div>
      <input id="read-share" type="range" min="0" max="100" value={Math.round(app.custom.read * 100)} oninput={(e) => set({ read: +e.currentTarget.value / 100 })} class="mt-2 w-full accent-white" />
      <div class="mt-3 grid grid-cols-1 gap-3 @md:grid-cols-3">
        <NumberField label="Database queries per request" hint="Run one after another" value={app.custom.queries} min={0} max={200} onchange={(n) => set({ queries: n })} />
        <NumberField label="Your code's CPU time" unit="ms" hint="Per request, without waiting" value={app.custom.cpuMs} min={0} max={60000} onchange={(n) => set({ cpuMs: n })} />
        <NumberField label="Response size" unit="KB" hint="Affects phones and egress" value={app.custom.payloadKb} min={0.1} max={100000} onchange={(n) => set({ payloadKb: n })} />
      </div>
    </div>
  {:else}
    <p class="hint mt-1">{Math.round(wl.read * 100)}% reads, {Math.round(wl.write * 100)}% writes, 1 database query per request. Counts the framework's own CPU time only; choose Custom to add yours.</p>
  {/if}
</div>
