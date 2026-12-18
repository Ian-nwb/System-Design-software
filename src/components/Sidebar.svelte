<script lang="ts">
  import { CATALOG, CATALOG_EXPECTED, GROUPS } from '../data/catalog';
  import { HOST_KINDS, HOSTS } from '../data/hosting';
  import { SLOTS, type SlotId } from '../data/types';
  import { app } from '../lib/store.svelte';

  let q = $state('');
  let group = $state('all');

  type Row = { id: string; name: string; group: string; role: string; slot: SlotId; experimental: boolean };
  const hostRows: Row[] = HOSTS.map((h) => ({ id: h.id, name: h.name, group: 'Hosting', role: HOST_KINDS[h.kind].label, slot: 'hosting', experimental: false }));
  const rows: Row[] = [...CATALOG, ...hostRows];
  const matches = (r: Row) => {
    const f = app.librarySlot;
    if (f === 'web') return r.slot === 'frontend' && r.role !== 'mobile';
    if (f === 'mobile') return r.role === 'mobile';
    return f === 'all' || r.slot === f;
  };
  const visible = $derived.by(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) => matches(r) && (group === 'all' || r.group === group) &&
      (!t || r.name.toLowerCase().includes(t) || r.group.toLowerCase().includes(t) || r.role.toLowerCase().includes(t)));
  });
  const ok = CATALOG.length === CATALOG_EXPECTED;
  const field = 'w-full rounded-md border border-line-hi bg-bg px-3 py-2 text-[13px] text-fg focus:border-fg focus:outline-none';

  function dragStart(e: DragEvent, id: string) {
    e.dataTransfer?.setData('text/plain', id);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy';
    app.dragging = id;
  }
</script>

<div class="flex h-full flex-col">
  <div class="space-y-3 border-b border-line p-4">
    <div class="flex items-center justify-between">
      <h2 class="text-[15px] font-semibold">Library</h2>
      <span class="num rounded-full border px-2.5 py-0.5 text-xs {ok ? 'border-line-hi text-mute' : 'border-red-500 text-red-400'}" title="Components in the catalog versus the spec. Hosting targets are listed separately.">
        Catalog {CATALOG.length}/{CATALOG_EXPECTED}{ok ? '' : ' MISSING'}
      </span>
    </div>
    <input bind:value={q} type="search" placeholder="Search by name, language or category" aria-label="Search components" class="{field} placeholder:text-dim" />
    <div class="grid grid-cols-2 gap-2">
      <select bind:value={app.librarySlot} aria-label="Filter by type" class={field}>
        <option value="all">All types</option>
        <option value="web">Web frontends</option>
        <option value="mobile">Mobile apps</option>
        {#each SLOTS as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
      </select>
      <select bind:value={group} aria-label="Filter by language or category" class={field}>
        <option value="all">All languages</option>
        {#each GROUPS as g (g)}<option value={g}>{g}</option>{/each}
        <option value="Hosting">Hosting</option>
      </select>
    </div>
    <p class="hint">{visible.length} shown</p>
  </div>

  <ul class="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
    {#each visible as r (r.id)}
      {@const n = app.count(r.id)}
      <li draggable="true" ondragstart={(e) => dragStart(e, r.id)} ondragend={() => (app.dragging = null)}
        class="flex cursor-grab items-center gap-3 rounded-lg border border-transparent px-3 py-2.5 hover:border-line hover:bg-panel active:cursor-grabbing">
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm text-fg">{r.name}{#if r.experimental}<span class="ml-1.5 rounded border border-line px-1 text-[10px] text-dim">experimental</span>{/if}</p>
          <p class="truncate text-xs text-dim">{r.group} <span class="text-line-hi">/</span> {r.role}</p>
        </div>
        {#if n}<span class="num text-xs text-mute" title="In your architecture">{n > 1 ? `x${n}` : 'added'}</span>{/if}
        <button class="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-line-hi text-xl leading-none text-mute hover:border-fg hover:text-fg lg:h-8 lg:w-8 lg:text-lg" aria-label="Add {r.name}" onclick={() => app.add(r.id)}>+</button>
      </li>
    {:else}
      <li class="rounded-lg border border-dashed border-line p-8 text-center text-[13px] text-dim">No matching components</li>
    {/each}
  </ul>
</div>
