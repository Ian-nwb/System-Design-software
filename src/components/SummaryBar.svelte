<script lang="ts">
  import { app } from '../lib/store.svelte';
  const r = $derived(app.result);
</script>

<button class="flex w-full items-center gap-3 border-b border-line bg-panel px-4 py-2 text-left lg:hidden" onclick={() => (app.go('results'))} aria-label="Open results">
  <span class="num flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line-hi bg-bg text-xl font-bold">{r.grade}</span>
  <span class="grid min-w-0 flex-1 grid-cols-3 gap-2">
    <span><span class="block text-[11px] text-dim">p95</span><span class="num block text-sm">{r.ready ? `${r.p95} ms` : '-'}</span></span>
    <span><span class="block text-[11px] text-dim">Capacity</span><span class="num block text-sm">{r.ready ? `${r.rps.toLocaleString('en-US')}` : '-'}<span class="ml-1 text-xs text-dim">RPS</span></span></span>
    <span><span class="block text-[11px] text-dim">Uptime</span><span class="num block text-sm">{r.ready ? `${(r.availability * 100).toFixed(2)}%` : '-'}</span></span>
  </span>
  <svg class="h-4 w-4 shrink-0 text-dim" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 3l5 5-5 5" /></svg>
</button>
