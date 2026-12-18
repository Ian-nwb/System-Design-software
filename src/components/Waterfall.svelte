<script lang="ts">
  import { app } from '../lib/store.svelte';
  const stages = $derived(app.result.stages);
  const total = $derived(Math.max(1, stages.reduce((a, s) => a + s.ms, 0)));
  // monochrome ramp keeps the bar legible without colour coding
  const shade = ['#fafafa', '#d4d4d4', '#bdbdbd', '#a3a3a3', '#f0f0f0', '#737373', '#e5e5e5', '#8a8a8a', '#525252'];
</script>

<section aria-label="Request waterfall" class="card p-4">
  <div class="mb-3 flex items-baseline justify-between">
    <h2 class="text-[15px] font-semibold">Request waterfall</h2>
    <span class="num text-xs text-dim">{Math.round(total * 10) / 10} ms total</span>
  </div>
  <div class="flex h-7 w-full overflow-hidden rounded border border-line bg-bg" role="img" aria-label="Stacked time breakdown">
    {#each stages as s, i (s.key)}
      {#if s.ms > 0}<div style="width:{(s.ms / total) * 100}%; background:{shade[i]}" title="{s.label}: {s.ms} ms"></div>{/if}
    {/each}
  </div>
  <ul class="mt-3 space-y-1.5">
    {#each stages as s, i (s.key)}
      {#if s.ms > 0 || !['svc', 'proxy'].includes(s.key)}<li class="num flex items-center gap-2 text-[13px]">
        <span class="h-2.5 w-2.5 shrink-0 rounded-sm" style="background:{shade[i]}"></span>
        <span class="flex-1 text-mute">{s.label}</span>
        <span class="text-fg">{s.ms} ms</span>
        <span class="w-9 text-right text-dim">{Math.round((s.ms / total) * 100)}%</span>
      </li>{/if}
    {/each}
  </ul>
</section>
