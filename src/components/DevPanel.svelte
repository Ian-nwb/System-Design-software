<script lang="ts">
  import { app } from '../lib/store.svelte';
  const r = $derived(app.result);
  const fmt = (n: number) => n.toLocaleString('en-US');
  const cells = $derived([
    ['MVP build', r.ready ? `${r.mvpDays} days` : '-', r.ready ? `${r.mvpWeeks} weeks, likely ${Math.floor(app.range.mvpDays[0])} to ${Math.ceil(app.range.mvpDays[1])} days` : ''],
    ['DX score', r.ready ? `${r.dx} / 10` : '-', ''],
    ['Containers', String(r.dockerServices), ''],
    ['Ops complexity', `${r.complexity} / 10`, `${r.serviceCount} service${r.serviceCount === 1 ? '' : 's'}, ${r.hosts.length} host${r.hosts.length === 1 ? '' : 's'}`],
  ]);
</script>

<section aria-label="Development estimate" class="card p-4">
  <h2 class="mb-3 text-[15px] font-semibold">Development time and complexity</h2>
  <dl class="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
    {#each cells as [k, v, sub] (k)}
      <div class="bg-panel px-3 py-2.5"><dt class="text-xs text-dim">{k}</dt><dd class="num mt-0.5 text-[15px]">{v}</dd>{#if sub}<dd class="hint">{sub}</dd>{/if}</div>
    {/each}
  </dl>
  <div class="mt-4 rounded-lg border border-line bg-bg p-3">
    <div class="flex justify-between text-[13px]"><span class="text-mute">RAM footprint (all replicas)</span><span class="num text-fg">{fmt(r.ramMb)} MB{r.ramBudgetMb ? ` of ${fmt(r.ramBudgetMb)} MB` : ''}</span></div>
    {#if r.ramBudgetMb}
      {@const p = r.ramMb / r.ramBudgetMb}
      <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-panel"><div class="h-full rounded-full {p > 1 ? 'bg-red-400' : p > 0.8 ? 'bg-amber-300' : 'bg-fg'}" style="width:{Math.min(100, p * 100)}%"></div></div>
    {/if}
  </div>
</section>
