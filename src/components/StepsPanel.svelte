<script lang="ts">
  import { app } from '../lib/store.svelte';
  const steps = $derived(app.result.steps);
</script>

{#if app.result.ready}
  <details class="card group p-4">
    <summary class="flex cursor-pointer list-none items-center justify-between text-[15px] font-semibold"><span>How these were worked out</span><span class="num text-dim group-open:hidden">+</span><span class="num hidden text-dim group-open:inline">&minus;</span></summary>
    <dl class="mt-3 divide-y divide-line">
      {#each steps as s (s.label)}
        <div class="py-2.5"><div class="flex items-baseline justify-between gap-3"><dt class="text-[13px] font-medium">{s.label}</dt><dd class="num shrink-0 text-[13px]">{s.value}</dd></div><dd class="hint mt-0.5">{s.how}</dd></div>
      {/each}
    </dl>
    <p class="hint mt-2">Likely ranges come from running the model 100 times with the uncertain inputs (CPU cost, database speed, network, slow requests, effort) varied, then keeping the middle 80%.</p>
  </details>
{/if}
