<script lang="ts">
  import { HOSTS, HOST_KINDS } from '../data/hosting';
  import type { HostKind } from '../data/types';
  import { app } from '../lib/store.svelte';
  let open = $state<HostKind | null>(null);
  const kinds = Object.entries(HOST_KINDS) as [HostKind, (typeof HOST_KINDS)[HostKind]][];
  const has = (k: HostKind) => app.slots.hosting.some((e) => app.hostKind(e) === k);
</script>

<div class="mb-3">
  <p class="label mb-2 px-1">How will you run it?</p>
  <div class="grid grid-cols-2 gap-1 rounded-lg border border-line bg-bg p-1 @lg:grid-cols-5">
    {#each kinds as [k, v] (k)}
      <button aria-expanded={open === k} onclick={() => (open = open === k ? null : k)}
        class="rounded-md px-2 py-2 text-[13px] font-medium transition {k === 'serverless' ? 'col-span-2 @lg:col-span-1' : ''} {open === k ? 'bg-fg text-bg' : has(k) ? 'bg-line text-fg' : 'text-mute hover:bg-line hover:text-fg'}">{v.label}{#if has(k)}<span class="sr-only"> (in use)</span>{/if}</button>
    {/each}
  </div>
  {#if open}
    {@const k = open}
    <div class="mt-2 rounded-lg border border-line bg-bg p-3.5">
      <p class="text-[13px] text-mute">{HOST_KINDS[k].about}</p>
      <p class="hint mt-1">Good for: {HOST_KINDS[k].good}</p>
      <div class="mt-3 flex flex-wrap gap-2">
        {#each HOSTS.filter((h) => h.kind === k && h.id !== 'custom') as h (h.id)}
          <button class="rounded-full border border-line-hi px-3 py-1.5 text-xs text-mute hover:border-fg hover:text-fg" onclick={() => { app.add(h.id); open = null; }}>+ {h.name}</button>
        {/each}
        {#if k !== 'serverless'}<button class="rounded-full border border-line-hi px-3 py-1.5 text-xs text-fg hover:border-fg" onclick={() => { app.addServer(k); open = null; }}>+ Your own size</button>{/if}
      </div>
    </div>
  {/if}
</div>
