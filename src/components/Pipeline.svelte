<script lang="ts">
  import { find, itemById } from '../data/catalog';
  import { SLOTS, type SlotId } from '../data/types';
  import { app } from '../lib/store.svelte';
  import DiagramView from './DiagramView.svelte';
  import HostPicker from './HostPicker.svelte';
  import EntryRow from './EntryRow.svelte';

  const lanes: { title: string; blurb: string; slots: SlotId[] }[] = [
    { title: 'Clients', blurb: 'Web and mobile apps. Add one per platform (web, iOS, Android) and set each one\'s share of users.', slots: ['frontend'] },
    { title: 'Compute', blurb: 'Add several full-stack apps (say Laravel and Next.js) or several backends to model multiple apps and microservices.', slots: ['fullstack', 'backend', 'workers'] },
    { title: 'Edge', blurb: 'Reverse proxy or ingress in front of your apps. Choose None if the platform handles it.', slots: ['proxy'] },
    { title: 'Hosting', blurb: 'Where things run. Add several providers (Vercel, Render, AWS, Google Cloud, Azure) to split the stack.', slots: ['hosting'] },
    { title: 'Data', blurb: 'State, speed and messaging.', slots: ['cache', 'database', 'search', 'broker'] },
    { title: 'Platform', blurb: 'Auth, observability, admin tooling.', slots: ['tools'] },
  ];
  const def = (id: SlotId) => SLOTS.find((s) => s.id === id)!;
  let view = $state<'list' | 'diagram'>('list');
  let over = $state<SlotId | null>(null);
  const proxyOptions = $derived([{ id: null as string | null, name: 'None' }, ...['Nginx', 'Apache httpd', 'Caddy', 'Traefik'].map((n) => ({ id: find(n) as string | null, name: n }))]);
  const proxyActive = $derived(app.slots.proxy.length === 0 ? null : app.slots.proxy.length === 1 ? app.slots.proxy[0].id : undefined);
  const valid = (s: SlotId) => !!app.dragging && app.slotFor(app.dragging) === s;

  function drop(e: DragEvent, s: SlotId) {
    e.preventDefault();
    const id = e.dataTransfer?.getData('text/plain') || app.dragging;
    over = null; app.dragging = null;
    if (id) app.add(id, s);
  }
  const suggested = $derived.by(() => {
    const names = [...app.slots.database, ...app.slots.search, ...app.slots.broker].map((e) => itemById.get(e.id)?.name).filter(Boolean) as string[];
    return [...itemById.values()].filter((i) => i.kind === 'admin' && !app.has(i.id) && i.adminFor?.some((f) => names.includes(f)));
  });
</script>

<section aria-label="Pipeline" class="space-y-7">
  <div class="flex items-center justify-between gap-3">
    <h2 class="text-[15px] font-semibold">Architecture</h2>
    <div class="flex items-center gap-3">
      {#if !app.isEmpty}<button class="py-1.5 text-[13px] text-dim underline decoration-line-hi underline-offset-4 hover:text-fg" onclick={() => app.clear()}>Clear all</button>{/if}
      <div role="radiogroup" aria-label="Architecture view" class="flex gap-1 rounded-lg border border-line bg-bg p-1">
        {#each [['list', 'Edit'], ['diagram', 'Diagram']] as const as [k, label] (k)}
          <button role="radio" aria-checked={view === k} onclick={() => (view = k)} class="rounded-md px-3 py-1.5 text-[13px] font-medium {view === k ? 'bg-fg text-bg' : 'text-mute hover:text-fg'}">{label}</button>
        {/each}
      </div>
    </div>
  </div>
  {#if view === 'diagram'}<DiagramView />{:else}
  {#if app.isEmpty}
    <div class="rounded-xl border border-dashed border-line-hi bg-panel/40 p-6 text-center">
      <p class="text-sm font-medium">Start with what your users open</p>
      <p class="hint mx-auto mt-1 max-w-md">Add a web frontend or a mobile app to see load times right away. Then add a backend, database and hosting to see server latency, capacity and cost.</p>
      <button class="mt-4 rounded-md bg-fg px-4 py-2.5 text-[13px] font-semibold text-bg" onclick={() => app.browse('frontend')}>Browse clients</button>
    </div>
  {/if}
  {#each lanes as lane (lane.title)}
    <div>
      <div class="mb-2.5 lg:flex lg:items-baseline lg:gap-2.5"><h3 class="text-[13px] font-semibold text-fg">{lane.title}</h3><p class="hint">{lane.blurb}</p></div>
      <div class="grid grid-cols-1 gap-3 {lane.slots.length > 1 && lane.slots.length !== 3 ? '@2xl:grid-cols-2' : ''}">
        {#each lane.slots as sid (sid)}
          {@const d = def(sid)}
          {@const list = app.slots[sid]}
          <div role="group" aria-label={d.label}
            ondragover={(e) => { e.preventDefault(); over = sid; }} ondragleave={() => (over = null)} ondrop={(e) => drop(e, sid)}
            class="rounded-xl border p-3 transition {over === sid && valid(sid) ? 'border-fg bg-panel' : valid(sid) ? 'border-dashed border-mute bg-panel/60' : app.dragging ? 'border-line opacity-40' : 'border-line bg-panel/50'}">
            <div class="mb-2 flex items-center justify-between px-1">
              <span class="text-xs font-medium text-mute">{d.label}</span>
              <span class="hint">{list.length ? `${list.length} selected` : d.multi ? 'multiple allowed' : 'one'}</span>
            </div>
            {#if sid === 'hosting'}<HostPicker />{/if}
            {#if sid === 'proxy'}
              <div role="radiogroup" aria-label="Reverse proxy" class="mb-3 grid grid-cols-2 gap-1 rounded-lg border border-line bg-bg p-1 @lg:grid-cols-5">
                {#each proxyOptions as o (o.name)}
                  <button role="radio" aria-checked={proxyActive === o.id} onclick={() => app.setProxy(o.id)}
                    class="rounded-md px-2 py-2 text-[13px] font-medium transition {proxyActive === o.id ? 'bg-fg text-bg' : 'text-mute hover:bg-line hover:text-fg'}">{o.name}</button>
                {/each}
              </div>
              {#if app.slots.hosting.length > 1}<p class="hint mb-3 px-1">With several providers, pick a proxy per provider: choose one, then drag more from the library to add another.</p>{/if}
            {/if}
            {#if list.length === 0 && sid === 'proxy'}
              <p class="hint px-1">No proxy: the app terminates TLS itself, and replicas on a bare VPS are not load-balanced.</p>
            {:else if list.length === 0}
              <button class="w-full rounded-lg border border-dashed border-line px-3 py-4 text-center text-[13px] text-dim hover:border-line-hi hover:text-fg" onclick={() => app.browse(sid)}><span class="hidden lg:inline">Drop a component here, or click to browse</span><span class="lg:hidden">+ Add from the library</span></button>
            {:else}
              <ul class="space-y-2.5">
                {#each list as e, i (e.uid)}<EntryRow slot={sid} entry={e} index={i} />{/each}
              </ul>
            {/if}
            {#if sid === 'tools' && suggested.length}
              <div class="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                <span class="hint">Admin UIs for your data stores</span>
                {#each suggested as a (a.id)}
                  <button class="rounded-full border border-line-hi px-2.5 py-1 text-xs text-mute hover:border-fg hover:text-fg" onclick={() => app.add(a.id)}>+ {a.name}</button>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {/each}
  {/if}
</section>
