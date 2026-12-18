<script lang="ts">
  import { app } from '../lib/store.svelte';
  const tag = { info: 'INFO', warn: 'WARN', bad: 'RISK', good: 'GOOD' } as const;
  const tone = { info: 'text-dim', warn: 'text-amber-300', bad: 'text-red-400', good: 'text-emerald-300' } as const;
</script>

<section aria-label="Insights" class="card p-4">
  <h2 class="mb-3 text-[15px] font-semibold">Insights</h2>
  {#if app.result.insights.length === 0}
    <p class="hint">No issues detected.</p>
  {:else}
    <ul class="space-y-3">
      {#each app.result.insights as i (i.text)}
        <li class="flex gap-3 text-[13px] leading-snug"><span class="num mt-0.5 w-10 shrink-0 text-[11px] {tone[i.level]}">{tag[i.level]}</span><span class="min-w-0 text-mute">{i.text}{#if i.fix}{@const f = i.fix}<button class="mt-1.5 block rounded-md border border-line-hi px-2.5 py-1.5 text-xs text-fg hover:border-fg lg:py-1" onclick={() => app.applyFix(f)}>{f.label}</button>{/if}</span></li>
      {/each}
    </ul>
  {/if}
</section>
