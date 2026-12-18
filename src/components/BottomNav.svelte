<script lang="ts">
  import { app } from '../lib/store.svelte';
  const warn = $derived(app.result.insights.filter((i) => i.level === 'bad' || i.level === 'warn').length);
  const items = [
    { k: 'library', label: 'Library' },
    { k: 'build', label: 'Build' },
    { k: 'results', label: 'Results' },
  ] as const;
</script>

<nav class="safe-bottom grid grid-cols-3 border-t border-line bg-panel lg:hidden" aria-label="Panels">
  {#each items as it (it.k)}
    {@const on = app.view === it.k}
    <button class="relative flex flex-col items-center gap-1 py-2.5 text-[12px] {on ? 'font-medium text-fg' : 'text-dim'}" aria-current={on ? 'page' : undefined} onclick={() => app.go(it.k)}>
      <svg class="h-5 w-5" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        {#if it.k === 'library'}<rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" />
        {:else if it.k === 'build'}<path d="M10 3l7 3.5-7 3.5-7-3.5L10 3z" /><path d="M3 10l7 3.5 7-3.5" /><path d="M3 13.5L10 17l7-3.5" />
        {:else}<path d="M3 16V9M8 16V4M13 16v-6M18 16V7" />{/if}
      </svg>
      {it.label}
      {#if it.k === 'build' && app.componentCount}<span class="num absolute right-[28%] top-1.5 rounded-full bg-fg px-1.5 text-[10px] font-semibold text-bg">{app.componentCount}</span>{/if}
      {#if it.k === 'results' && warn}<span class="num absolute right-[28%] top-1.5 rounded-full bg-amber-300 px-1.5 text-[10px] font-semibold text-bg">{warn}</span>{/if}
    </button>
  {/each}
</nav>
