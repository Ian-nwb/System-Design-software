<script lang="ts">
  import { itemById } from '../data/catalog';
  import type { ServerSize } from '../lib/sizing';
  import { app } from '../lib/store.svelte';
  const gb = (mb: number) => (mb >= 1024 ? `${Math.round((mb / 1024) * 10) / 10} GB` : `${Math.round(mb)} MB`);
  const label = (uid: string) => { const e = Object.values(app.slots).flat().find((x) => x.uid === uid); return e?.name?.trim() || itemById.get(e?.id ?? '')?.name || ''; };
  const copies = (s: ServerSize) => Object.entries(s.replicas).map(([uid, n]) => `${label(uid)} x${n}`).join(', ');
  const bigger = (s: ServerSize) => s.have.cores > s.need.cores || s.have.ramGb > s.need.ramGb;
  // the largest memory users first; the rest are summed
  const parts = (s: ServerSize) => { const p = [...s.parts].sort((a, b) => b.mb - a.mb); const rest = p.slice(4).reduce((n, x) => n + x.mb, 0); return rest ? [...p.slice(0, 4), { label: 'Everything else', mb: rest }] : p; };
</script>

{#each app.sizes as s (s.uid)}
  <section class="card p-4" aria-label="Server size">
    <h2 class="text-[15px] font-semibold">What server do you need?</h2>
    <p class="hint mt-0.5">{s.isNew ? 'You have not picked a host yet. For' : `${s.name}, for`} {app.targetRps.toLocaleString('en-US')} RPS with 30% spare CPU.</p>
    <dl class="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
      {#each [['CPU', `${s.need.cores} core${s.need.cores === 1 ? '' : 's'}`, `${s.have.cores} now`, s.have.cores < s.need.cores], ['Memory', `${s.need.ramGb} GB`, `${s.have.ramGb} GB now`, s.have.ramGb < s.need.ramGb]] as const as [k, v, now, short] (k)}
        <div class="bg-panel px-3 py-2.5"><dt class="text-xs text-dim">{k}{s.nodes > 1 ? ' per node' : ''}</dt><dd class="num mt-0.5 text-xl font-semibold">{v}</dd>{#if !s.isNew}<dd class="text-xs {short ? 'text-amber-300' : 'text-dim'}">{now}</dd>{/if}</div>
      {/each}
    </dl>
    {#if s.blocked}<p class="mt-3 text-[13px] text-amber-300">{s.blocked}</p>
    {:else}
      <p class="mt-3 text-[13px] text-mute">{s.enough ? (bigger(s) ? 'Your server has more than enough. A smaller one would also cope.' : 'Your server is the right size.') : s.isNew ? 'A server this size can handle it.' : 'Your server needs a change to handle this.'}{` At this size the busiest part is ${s.busiest.label}, at ${Math.max(1, Math.round(s.busiest.util * 100))}%.`}{copies(s) ? ` Run more copies: ${copies(s)}.` : ''}{s.addProxy ? ' Each copy uses only one core, so add a reverse proxy to share traffic between them.' : ''}</p>
      {#if !s.enough || bigger(s)}<button class="mt-3 rounded-md border border-line-hi px-3 py-2 text-[13px] text-fg hover:border-fg lg:py-1.5" onclick={() => app.useSize(s)}>{s.isNew ? 'Add this server' : 'Use this size'}{s.addProxy ? ' and Caddy' : ''}</button>{/if}
    {/if}
    <h3 class="label mt-4">What uses the memory</h3>
    <ul class="mt-1.5 space-y-1 text-[13px]">
      {#each parts(s) as p, i (i)}<li class="flex justify-between gap-3"><span class="truncate text-mute">{p.label}</span><span class="num shrink-0">{gb(p.mb)}</span></li>{/each}
      <li class="flex justify-between gap-3 border-t border-line pt-1"><span class="text-mute">With system and 20% spare{s.nodes > 1 ? ', per node' : ''}</span><span class="num">{gb(s.ramMb)}</span></li>
    </ul>
  </section>
{/each}

{#each app.functions as f (f.uid)}
  <section class="card p-4" aria-label="Serverless size">
    <h2 class="text-[15px] font-semibold">What will run on serverless?</h2>
    <p class="hint mt-0.5">{f.name}, at {app.targetRps.toLocaleString('en-US')} RPS. There is no server to size.</p>
    <dl class="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
      <div class="bg-panel px-3 py-2.5"><dt class="text-xs text-dim">Copies at the peak</dt><dd class="num mt-0.5 text-xl font-semibold">{f.instances.toLocaleString('en-US')}</dd><dd class="text-xs text-dim">if each handles one request at a time</dd></div>
      <div class="bg-panel px-3 py-2.5"><dt class="text-xs text-dim">Memory per copy</dt><dd class="num mt-0.5 text-xl font-semibold">{gb(f.memoryMb)}</dd><dd class="text-xs {f.memoryMb > f.limitMb ? 'text-amber-300' : 'text-dim'}">{gb(f.limitMb)} {f.memoryMb > f.limitMb ? 'is the limit here' : 'in this plan'}</dd></div>
    </dl>
    <p class="mt-3 text-[13px] text-mute">Check the platform's limit on simultaneous copies, and use a connection pooler so they do not exhaust your database's connections.{f.stranded.length ? ` ${f.stranded.join(', ')} cannot run here and ${f.stranded.length === 1 ? 'needs' : 'need'} a server or a managed service.` : ''}</p>
  </section>
{/each}
