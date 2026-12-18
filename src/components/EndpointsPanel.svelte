<script lang="ts">
  import { app } from '../lib/store.svelte';
  const r = $derived(app.result);
</script>

{#if r.endpoints.length > 1}
  <section class="card p-4" aria-label="Public endpoints">
    <h2 class="text-[15px] font-semibold">Public endpoints</h2>
    <p class="hint mt-0.5">The grade and charts describe the main backend. Services with their own traffic are measured separately.</p>
    <ul class="mt-3 space-y-2.5">
      {#each r.endpoints as e (e.uid)}
        <li class="rounded-lg border border-line bg-bg p-3">
          <div class="flex items-baseline justify-between gap-3">
            <span class="truncate text-[13px] font-medium">{e.label}{#if e.main}<span class="ml-2 rounded-full border border-line-hi px-2 py-0.5 text-[11px] font-normal text-mute">Main</span>{/if}</span>
            <span class="num shrink-0 text-xs text-dim">{Math.round(e.share * 100)}%, {e.rps.toLocaleString('en-US')} RPS</span>
          </div>
          <dl class="num mt-2 grid grid-cols-4 gap-2 text-[13px]">
            {#each [['p50', `${e.p50} ms`], ['p95', `${e.p95} ms`], ['p99', `${e.p99} ms`], ['Uptime', `${(e.availability * 100).toFixed(2)}%`]] as [k, v] (k)}
              <div><dt class="text-[11px] text-dim">{k}</dt><dd>{v}</dd></div>
            {/each}
          </dl>
        </li>
      {/each}
    </ul>
  </section>
{/if}
