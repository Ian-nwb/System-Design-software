<script lang="ts">
  import { app } from '../lib/store.svelte';
  const r = $derived(app.result);
  const pct = (n: number) => Math.round(n * 100);
  const tone = (u: number) => (u > 1 ? 'bg-red-400' : u > 0.7 ? 'bg-amber-300' : 'bg-fg');
  const fmt = (n: number) => n.toLocaleString('en-US');
  const downtime = (m: number) => (m >= 120 ? `${Math.round(m / 60)} h` : `${m} min`);
  const needsMore = $derived(r.services.some((s) => s.needReplicas > s.replicas) || r.hosts.some((h) => !h.serverless && h.nodesNeeded > h.nodes));
</script>

<section class="card p-4" aria-label="Capacity at target load">
  <div class="mb-3 flex items-start justify-between gap-3">
    <div>
      <h2 class="text-[15px] font-semibold">Capacity at {fmt(app.targetRps)} RPS</h2>
      <p class="hint mt-0.5">{r.bottleneck ? `Bottleneck: ${r.bottleneck}. ${r.overloaded ? "It cannot keep up with this load." : `p95 at this load: ${r.p95AtTarget} ms.`}` : 'Add a backend to see capacity.'}</p>
    </div>
    <button class="shrink-0 rounded-md border border-line-hi px-3 py-1.5 text-[13px] text-fg hover:border-fg disabled:opacity-40" disabled={!r.ready || !needsMore} onclick={() => app.autosize()}
      title="Set replicas and nodes so every component stays at or below 70% utilisation">Auto-size</button>
  </div>
  {#if r.services.length === 0}
    <p class="hint rounded-lg border border-dashed border-line p-4 text-center">No components to size yet.</p>
  {:else}
    <ul class="space-y-3">
      {#each r.services as s (s.uid)}
        <li>
          <div class="flex items-baseline justify-between gap-3">
            <span class="truncate text-[13px] font-medium">{s.label}</span>
            <span class="num shrink-0 text-[13px] {s.util > 1 ? 'text-red-400' : s.util > 0.7 ? 'text-amber-300' : 'text-fg'}">{pct(s.util)}%</span>
          </div>
          <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-bg"><div class="h-full rounded-full {tone(s.util)}" style="width:{Math.min(100, pct(s.util))}%"></div></div>
          <p class="hint mt-1">{s.host} / {s.replicas} {s.kind === 'data' ? 'node(s)' : 'replica(s)'} / {fmt(s.capRps)} RPS{s.needReplicas > s.replicas ? ` / needs ${s.needReplicas}` : ''}</p>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<section class="card p-4" aria-label="Hosts">
  <h2 class="mb-3 text-[15px] font-semibold">Hosts and nodes</h2>
  <ul class="space-y-3">
    {#each r.hosts as h (h.uid)}
      {@const ramPct = h.ramBudgetMb ? h.ramMb / h.ramBudgetMb : 0}
      <li class="rounded-lg border border-line bg-bg p-3">
        <div class="flex items-baseline justify-between gap-3"><span class="truncate text-[13px] font-medium">{h.name}</span><span class="num text-xs text-dim">${fmt(h.costLo)}{h.costHi > h.costLo ? ` - $${fmt(h.costHi)}` : ''}/mo</span></div>
        <p class="hint mt-0.5">{h.serverless ? 'Serverless: autoscaled, no nodes to manage' : `${h.nodes} node${h.nodes === 1 ? '' : 's'}${h.nodesNeeded > h.nodes ? ` (needs ${h.nodesNeeded})` : ''} / ${h.demandCores} of ${h.poolCores} core${h.poolCores === 1 ? '' : 's'} busy`} / {h.components} component{h.components === 1 ? '' : 's'}</p>
        {#if !h.serverless && h.ramBudgetMb}
          <div class="mt-2 flex items-center gap-2"><div class="h-1.5 flex-1 overflow-hidden rounded-full bg-panel"><div class="h-full rounded-full {tone(ramPct)}" style="width:{Math.min(100, pct(ramPct))}%"></div></div><span class="num text-xs text-dim">{fmt(h.ramMb)} / {fmt(h.ramBudgetMb)} MB</span></div>
        {/if}
      </li>
    {:else}
      <li class="hint">No hosting selected.</li>
    {/each}
  </ul>
  {#if r.egressUsd}<p class="hint mt-3">Includes about ${fmt(r.egressUsd)}/month of cross-provider egress.</p>{/if}
</section>

<section class="card p-4" aria-label="Availability">
  <h2 class="mb-3 text-[15px] font-semibold">Availability</h2>
  <div class="flex items-baseline gap-3"><span class="num text-3xl font-semibold">{(r.availability * 100).toFixed(r.availability > 0.9999 ? 3 : 2)}%</span><span class="hint">about {downtime(r.downtimeMinPerYear)} of downtime per year</span></div>
  <p class="hint mt-2">{r.spofs.length ? `Single points of failure: ${r.spofs.join(', ')}.` : 'No single points of failure in the request path.'}</p>
  <p class="hint mt-1">Replicas only add resilience when spread across more than one node.</p>
</section>
