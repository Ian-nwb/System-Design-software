<script lang="ts">
  import { clientKind, itemById } from '../data/catalog';
  import { hostById, hostProfile, HOST_KINDS } from '../data/hosting';
  import type { SlotId } from '../data/types';
  import { DEFAULT_SHARE, type Entry } from '../lib/engine';
  import { app } from '../lib/store.svelte';
  import HardwareEditor from './HardwareEditor.svelte';
  import Stepper from './Stepper.svelte';

  let { slot, entry, index }: { slot: SlotId; entry: Entry; index: number } = $props();
  const item = $derived(itemById.get(entry.id));
  const host = $derived(hostById(entry.id));
  const prof = $derived(hostProfile(entry.id, entry.hw));
  const isService = $derived(slot === 'backend' || slot === 'workers' || slot === 'fullstack');
  const isClient = $derived(slot === 'frontend');
  const kind = $derived(item && isClient ? clientKind(item) : 'web');
  const clientCount = $derived(app.slots.frontend.length);
  const clientShare = $derived(isClient ? entry.calls / Math.max(1e-9, app.slots.frontend.reduce((n, e) => n + e.calls, 0)) : 1);
  const kindLabel = { web: 'Web app', mobile: 'Mobile app' } as const;
  const fsCount = $derived(app.slots.fullstack.length);
  const hasBackend = $derived(app.slots.backend.length > 0);
  const share = $derived(slot === 'fullstack' ? entry.calls / Math.max(1e-9, app.slots.fullstack.reduce((n, e) => n + e.calls, 0)) : 1);
  const isGateway = $derived((slot === 'backend' && index === 0) || (slot === 'fullstack' && fsCount === 1 && !hasBackend));
  const isMain = $derived(slot === 'backend' && index === 0);
  const isSecondary = $derived(slot === 'backend' && index > 0);
  const mainName = $derived.by(() => { const m = app.slots.backend[0]; return m ? m.name?.trim() || itemById.get(m.id)?.name || 'The main backend' : ''; });
  const load = $derived(app.result.services.find((s) => s.uid === entry.uid)?.loadRps ?? 0);
  const rps = $derived(`${load.toLocaleString('en-US')} RPS`);
  const mainShare = $derived(app.result.endpoints.find((e) => e.main)?.share ?? 1);
  const effect = $derived({
    sync: `Receives ${rps}. ${mainName} waits for it, so it adds to response time.`,
    parallel: `Receives ${rps}. Runs alongside other parallel calls; only the slowest one counts.`,
    async: `Receives ${load.toLocaleString('en-US')} jobs per second through the broker. Does not slow responses.`,
    public: `Receives ${rps} directly from users or webhooks. ${mainName} is not involved.`,
  }[entry.mode]);
  const own = $derived(host ?? undefined);
  const hostChoices = $derived(app.slots.hosting.map((h) => ({ uid: h.uid, name: hostProfile(h.id, h.hw)?.name ?? h.id })));
  const primaryUid = $derived(app.slots.hosting[0]?.uid);
  const placed = $derived(entry.host && hostChoices.some((h) => h.uid === entry.host) ? entry.host : primaryUid);
  // serverless hosts autoscale, so replicas are not user-controlled for anything placed on them
  const placedHost = $derived(hostById(app.slots.hosting.find((h) => h.uid === placed)?.id ?? ''));
  const auto = $derived(slot !== 'hosting' && !!placedHost?.serverless && !!item?.runtime);
  const maxNodes = $derived(own?.maxNodes ?? 64);
  const patch = (p: Partial<Entry>) => app.update(slot, entry.uid, p);
</script>

<li class="@container rounded-lg border bg-bg p-3.5 {isMain && app.slots.backend.length > 1 ? 'border-line-hi' : 'border-line'}">
  <!-- narrow card: name and remove on top, replicas on their own row -->
  <div class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-3 @sm:grid-cols-[minmax(0,1fr)_auto_auto] @sm:gap-x-3">
    <div class="min-w-0 break-words">
      {#if isService || isClient}
        <input value={entry.name ?? ''} placeholder={item?.name} aria-label="Service name" onchange={(e) => patch({ name: e.currentTarget.value })}
          class="w-full truncate rounded border border-transparent bg-transparent px-1 py-0.5 text-sm font-medium text-fg placeholder:text-fg hover:border-line focus:border-line-hi focus:outline-none" />
        <p class="px-1 text-xs text-dim">{item?.name} <span class="text-line-hi">/</span> {isClient ? kindLabel[kind] : item?.group}{#if isMain}<span class="ml-2 rounded-full border border-line-hi px-2 py-0.5 text-[11px] text-fg">Main</span>{/if}</p>
      {:else}
        <p class="px-1 text-sm font-medium text-fg">{item?.name ?? prof?.name}</p>
        <p class="px-1 text-xs text-dim">{host ? `${prof?.tier}, ${prof ? HOST_KINDS[prof.kind].label : ''}` : item?.group}</p>
      {/if}
    </div>
    {#if slot !== 'tools' && slot !== 'frontend'}
      <div class="col-span-2 row-start-2 @sm:col-span-1 @sm:col-start-2 @sm:row-start-1">
        <Stepper value={entry.replicas} unit={host || slot === 'cache' || slot === 'broker' || slot === 'search' ? 'nodes' : slot === 'proxy' ? 'instances' : 'replicas'} min={1} max={maxNodes}
        disabled={host?.serverless || auto} auto="Serverless hosts autoscale" onchange={(n) => patch({ replicas: n })} />
      </div>
    {/if}
    <button class="col-start-2 row-start-1 flex h-9 w-9 shrink-0 @sm:col-start-3 items-center justify-center rounded text-xl leading-none text-dim hover:bg-line hover:text-fg lg:mt-0.5 lg:h-7 lg:w-7 lg:text-lg" aria-label="Remove {entry.name || item?.name || host?.name}" onclick={() => app.remove(slot, entry.uid)}>&times;</button>
  </div>
  {#if host && !host.serverless}<HardwareEditor {entry} />{/if}

  {#if isService || isClient || (slot !== 'hosting' && slot !== 'frontend' && hostChoices.length > 1)}
    <div class="mt-3 grid grid-cols-1 gap-3 border-t border-line pt-3 {isService && !isGateway && hostChoices.length > 1 ? '@lg:grid-cols-3' : '@sm:grid-cols-2'}">
      {#if isClient}
        <label class="block"><span class="label mb-1 block">Share of users (weight)</span>
          <input type="number" min="0.1" max="1000" step="0.5" value={entry.calls} onchange={(e) => patch({ calls: Math.max(0.1, +e.currentTarget.value || 1) })}
            class="num w-full rounded-md border border-line-hi bg-bg px-2.5 py-2 text-sm focus:border-fg focus:outline-none" /></label>
        <p class="hint self-center">{clientCount > 1 ? `${Math.round(clientShare * 100)}% of users` : 'All users'}</p>
        {#if kind !== 'web'}<p class="hint @sm:col-span-2">Installed on users' devices and shipped through the app stores, not hosted.</p>{/if}
      {/if}
      {#if isService}
        {#if isGateway}
          <p class="hint self-center @sm:col-span-2">{mainShare < 0.999 ? `Entry point: handles ${Math.round(mainShare * 100)}% of requests (${rps}).` : 'Entry point: receives every request.'}</p>
        {:else if slot === 'fullstack'}
          <label class="block"><span class="label mb-1 block">Traffic weight</span>
            <input type="number" min="0.1" max="1000" step="0.5" value={entry.calls} onchange={(e) => patch({ calls: Math.max(0.1, +e.currentTarget.value || 1) })}
              class="num w-full rounded-md border border-line-hi bg-bg px-2.5 py-1.5 text-sm focus:border-fg focus:outline-none" /></label>
          <p class="hint self-center">{fsCount > 1 ? `${Math.round(share * 100)}% of requests` : 'Entry for browser traffic.'}</p>
        {:else if isSecondary}
          <label class="block"><span class="label mb-1 block">How is it used?</span>
            <select value={entry.mode} onchange={(e) => patch({ mode: e.currentTarget.value as Entry['mode'] })} class="w-full rounded-md border border-line-hi bg-bg px-2 py-2 text-sm focus:border-fg focus:outline-none">
              <option value="sync">Main calls it and waits</option><option value="parallel">Main calls it in parallel</option><option value="async">Background jobs</option><option value="public">Gets its own traffic</option>
            </select></label>
          {#if entry.mode === 'public'}
            <label class="block"><span class="label mb-1 block">Share of all requests (%)</span>
              <input type="number" min="1" max="90" step="1" value={Math.round((entry.share ?? DEFAULT_SHARE) * 100)} onchange={(e) => patch({ share: Math.max(1, Math.min(90, +e.currentTarget.value || 10)) / 100 })}
                class="num w-full rounded-md border border-line-hi bg-bg px-2.5 py-1.5 text-sm focus:border-fg focus:outline-none" /></label>
          {:else}
            <label class="block"><span class="label mb-1 block">{entry.mode === 'async' ? 'Jobs per request' : 'Calls per request'}</span>
              <input type="number" min="0.01" max="50" step="any" value={entry.calls} onchange={(e) => patch({ calls: Math.max(0.01, +e.currentTarget.value || 1) })}
                class="num w-full rounded-md border border-line-hi bg-bg px-2.5 py-1.5 text-sm focus:border-fg focus:outline-none" /></label>
          {/if}
        {:else}
          <label class="block"><span class="label mb-1 block">{slot === 'workers' ? 'Jobs per request' : 'Calls per request'}</span>
            <input type="number" min="0.01" max="50" step="0.1" value={entry.calls} onchange={(e) => patch({ calls: Math.max(0.01, +e.currentTarget.value || 1) })}
              class="num w-full rounded-md border border-line-hi bg-bg px-2.5 py-1.5 text-sm focus:border-fg focus:outline-none" /></label>
          <p class="hint self-center">Consumes jobs asynchronously.</p>
        {/if}
      {/if}
      {#if hostChoices.length > 1 && slot !== 'hosting' && (!isClient || kind === 'web')}
        <label class="block"><span class="label mb-1 block">Runs on</span>
          <select value={placed} onchange={(e) => patch({ host: e.currentTarget.value })} class="w-full rounded-md border border-line-hi bg-bg px-2 py-2 text-sm focus:border-fg focus:outline-none">
            {#each hostChoices as h (h.uid)}<option value={h.uid}>{h.name}</option>{/each}
          </select></label>
      {/if}
    </div>
    {#if isSecondary}
      <div class="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p class="hint min-w-0 flex-1 basis-52">{effect}</p>
        <button class="shrink-0 rounded-md border border-line-hi px-3 py-2 text-xs text-mute hover:border-fg hover:text-fg lg:py-1.5" onclick={() => app.makeMain(entry.uid)}>Make main</button>
      </div>
    {/if}
  {/if}
</li>
