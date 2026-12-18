<script lang="ts">
  import { coreSpeed, CPU_GENERATIONS, defaultHardware, hostById, HOST_KINDS, ownServer } from '../data/hosting';
  import type { Hardware } from '../data/types';
  import type { Entry } from '../lib/engine';
  import { HW_LIMITS as L } from '../lib/persist';
  import { app } from '../lib/store.svelte';
  import NumberField from './NumberField.svelte';

  let { entry }: { entry: Entry } = $props();
  const stock = $derived(defaultHardware(hostById(entry.id)!));
  const hw = $derived(entry.hw);
  const size = $derived(app.sizes.find((s) => s.uid === entry.uid));
  const set = (p: Partial<Hardware>) => app.update('hosting', entry.uid, { hw: { ...(hw ?? stock), ...p } });
  const speed = $derived(hw ? coreSpeed(hw) : 1);
  const gen = $derived(hw ? CPU_GENERATIONS.findIndex((g) => g.ipc === hw.ipc) : -1);
  const fmt = (n: number) => String(Math.round(n * 100) / 100);
</script>

<div class="mt-3 border-t border-line pt-3">
  {#if size && !size.enough && !size.blocked}
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300/40 px-3 py-2">
      <p class="text-[13px] text-mute">You need <span class="num text-fg">{size.need.cores} core{size.need.cores === 1 ? '' : 's'}</span> and <span class="num text-fg">{size.need.ramGb} GB</span> for this traffic.</p>
      <button class="shrink-0 rounded-md border border-line-hi px-3 py-1.5 text-xs text-fg hover:border-fg" onclick={() => app.useSize(size)}>Use this size</button>
    </div>
  {/if}
  {#if !hw}
    <button class="text-xs text-mute underline decoration-line-hi underline-offset-4 hover:text-fg" onclick={() => set({})}>Use a different CPU or memory size</button>
  {:else}
    {#if entry.id === 'custom'}
      <label class="mb-3 block"><span class="label mb-1 block">Type</span>
        <select value={hw.kind ?? 'vps'} onchange={(e) => set({ kind: e.currentTarget.value as Hardware['kind'] })} class="w-full rounded-md border border-line-hi bg-bg px-2 py-2 text-sm focus:border-fg focus:outline-none">
          {#each ['paas', 'containers', 'vps', 'metal'] as const as k (k)}<option value={k}>{HOST_KINDS[k].label}</option>{/each}
        </select></label>
    {/if}
    <div class="grid grid-cols-2 gap-3 @lg:grid-cols-4">
      <NumberField label="Cores" value={hw.cores} min={L.cores[0]} max={L.cores[1]} onchange={(n) => set({ cores: Math.round(n) })} />
      <NumberField label="Clock speed" unit="GHz" value={hw.ghz} min={L.ghz[0]} max={L.ghz[1]} onchange={(n) => set({ ghz: n })} />
      <NumberField label="Memory" unit="GB" value={hw.ramGb} min={L.ramGb[0]} max={L.ramGb[1]} onchange={(n) => set({ ramGb: n })} />
      <NumberField label="Cost a month" unit="USD" value={hw.cost} min={L.cost[0]} max={L.cost[1]} onchange={(n) => set({ cost: n })} />
      <label class="col-span-2 block min-w-0"><span class="label mb-1 block">CPU type</span>
        <select value={gen} onchange={(e) => { const g = CPU_GENERATIONS[+e.currentTarget.value]; if (g) set({ ipc: g.ipc }); }} class="w-full rounded-md border border-line-hi bg-bg px-2 py-2 text-sm focus:border-fg focus:outline-none">
          {#each CPU_GENERATIONS as g, i (g.label)}<option value={i}>{g.label}</option>{/each}
          {#if gen < 0}<option value={-1}>My own value</option>{/if}
        </select></label>
      <div class="col-span-2"><NumberField label="Work per clock" unit="x" value={hw.ipc} min={L.ipc[0]} max={L.ipc[1]} onchange={(n) => set({ ipc: n })} /></div>
      <label class="col-span-full flex items-center gap-2.5 text-[13px] text-mute"><input type="checkbox" class="h-4 w-4 accent-white" checked={hw.smt} onchange={(e) => set({ smt: e.currentTarget.checked })} />Two threads per core (Hyper-Threading), adds about 25%</label>
    </div>
    <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
      <p class="hint min-w-0 flex-1 basis-52">Each core is {fmt(speed)}x a typical cloud vCPU ({fmt(hw.ghz)} / 3 GHz x {fmt(hw.ipc)}). Per machine: about {fmt(speed * hw.cores * (hw.smt ? 1.25 : 1))} of them.</p>
      <button class="shrink-0 rounded-md border border-line-hi px-3 py-2 text-xs text-mute hover:border-fg hover:text-fg lg:py-1.5" onclick={() => app.update('hosting', entry.uid, { hw: entry.id === 'custom' ? ownServer(hw.kind ?? 'vps').hw : undefined })}>Reset</button>
    </div>
  {/if}
</div>
