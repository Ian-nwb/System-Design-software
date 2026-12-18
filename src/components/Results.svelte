<script lang="ts">
  import { app } from '../lib/store.svelte';
  import GradeCard from './GradeCard.svelte';
  import Waterfall from './Waterfall.svelte';
  import EndpointsPanel from './EndpointsPanel.svelte';
  import StepsPanel from './StepsPanel.svelte';
  import LoadCurve from './LoadCurve.svelte';
  import SizePanel from './SizePanel.svelte';
  import ScalePanel from './ScalePanel.svelte';
  import DevPanel from './DevPanel.svelte';
  import Insights from './Insights.svelte';
  import ClientsPanel from './ClientsPanel.svelte';

  type Tab = 'overview' | 'clients' | 'latency' | 'scale' | 'build';
  let tab = $state<Tab>('overview');
  const tabs: [Tab, string][] = [['overview', 'Overview'], ['clients', 'Clients'], ['latency', 'Latency'], ['scale', 'Scale'], ['build', 'Build']];
  const warn = $derived(app.result.insights.filter((i) => i.level === 'bad' || i.level === 'warn').length);
</script>

<div class="flex h-full min-h-0 flex-col">
  <div class="flex gap-1 overflow-x-auto border-b border-line px-3 pt-3 max-lg:gap-0 lg:gap-0 lg:px-3 xl:gap-1 xl:px-4" role="tablist" aria-label="Results">
    {#each tabs as [k, label] (k)}
      <button role="tab" aria-selected={tab === k} onclick={() => (tab = k)}
        class="-mb-px shrink-0 whitespace-nowrap rounded-t-md border border-b-0 px-2 py-2.5 text-[13px] transition max-[359px]:px-1.5 max-[359px]:text-xs sm:px-3 lg:px-2 lg:py-2 xl:px-3 {tab === k ? 'border-line bg-bg font-medium text-fg' : 'border-transparent text-dim hover:text-fg'}">
        {label}{#if k === 'overview' && warn}<span class="num ml-1.5 rounded-full bg-line px-1.5 py-0.5 text-[10px] text-amber-300">{warn}</span>{/if}
      </button>
    {/each}
  </div>
  <div class="relative min-h-0 flex-1 space-y-4 overflow-y-auto p-4" role="tabpanel">
    {#if tab === 'overview'}<GradeCard /><Insights /><StepsPanel />
    {:else if tab === 'clients'}<ClientsPanel />
    {:else if tab === 'latency'}<EndpointsPanel /><Waterfall /><LoadCurve />
    {:else if tab === 'scale'}<SizePanel /><ScalePanel />
    {:else}<DevPanel />{/if}
  </div>
</div>
