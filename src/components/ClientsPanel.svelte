<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { NETWORKS, VITALS, type ClientRow } from '../lib/engine';

  const r = $derived(app.result);
  const modeText = { SPA: 'Single-page app', SSR: 'Server-rendered', Static: 'Static site', Native: 'Mobile app' } as const;
  const badge = { good: 'border-emerald-300/40 text-emerald-300', ok: 'border-amber-300/40 text-amber-300', poor: 'border-red-400/40 text-red-400' } as const;
  const word = { good: 'Good', ok: 'Needs work', poor: 'Poor' } as const;
  const limit = (c: ClientRow) => (c.kind === 'web' ? VITALS.lcpPoor : VITALS.launchPoor);
  const target = (c: ClientRow) => (c.kind === 'web' ? VITALS.lcp : VITALS.launch);
  const secs = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
</script>

{#if r.clients.length === 0}
  <section class="card p-6 text-center">
    <p class="text-sm font-medium">No clients yet</p>
    <p class="hint mt-1">Add a web frontend or a mobile app to see load time, responsiveness and download size.</p>
    <button class="mt-4 rounded-md bg-fg px-4 py-2 text-[13px] font-semibold text-bg" onclick={() => app.browse('frontend')}>Browse clients</button>
  </section>
{:else}
  <p class="hint px-1">First visit on {NETWORKS[app.network].label}{r.ready ? '' : ', without an API'}.</p>
  {#each r.clients as c (c.uid)}
    <section class="card p-4" aria-label={c.label}>
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 class="truncate text-[15px] font-semibold">{c.label}</h2>
          <p class="hint">{modeText[c.mode]}, {Math.round(c.share * 100)}% of users</p>
        </div>
        <span class="shrink-0 rounded-full border px-2.5 py-0.5 text-xs {badge[c.rating]}">{word[c.rating]}</span>
      </div>
      <div class="mt-4 flex items-baseline justify-between"><span class="text-[13px] text-mute">{c.kind === 'web' ? 'Largest Contentful Paint' : 'Launch to first data'}</span><span class="num text-lg font-semibold">{secs(c.loadMs)}</span></div>
      <div class="relative mt-2 h-2 rounded-full bg-bg">
        <div class="h-full rounded-full bg-fg" style="width:{Math.min(100, (c.loadMs / limit(c)) * 100)}%"></div>
        <div class="absolute -top-1 h-4 w-px bg-mute" style="left:{(target(c) / limit(c)) * 100}%" title="Target"></div>
      </div>
      <p class="hint mt-1.5">Target {secs(target(c))}. Most time goes to {c.blame}.</p>
      <dl class="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
        {#if c.kind === 'web'}
          <div class="bg-panel px-3 py-2.5"><dt class="text-xs text-dim">JavaScript</dt><dd class="num text-[15px]">{c.jsKb} KB</dd></div>
          <div class="bg-panel px-3 py-2.5"><dt class="text-xs text-dim">INP</dt><dd class="num text-[15px]">{c.inpMs} ms</dd></div>
        {:else}
          <div class="bg-panel px-3 py-2.5"><dt class="text-xs text-dim">Store download</dt><dd class="num text-[15px]">{c.appMb} MB</dd></div>
          <div class="bg-panel px-3 py-2.5"><dt class="text-xs text-dim">Network round trip</dt><dd class="num text-[15px]">{c.rttMs} ms</dd></div>
        {/if}
      </dl>
    </section>
  {/each}
{/if}
