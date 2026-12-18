<script lang="ts">
  import { compute } from '../lib/engine';
  import { compareStacks, money } from '../lib/range';
  import { app, type SavedStack } from '../lib/store.svelte';
  import Modal from './Modal.svelte';

  let name = $state('');
  let against = $state<string | null>(null);
  let confirming = $state<string | null>(null);
  const other = $derived(app.saved.find((s) => s.id === against));
  const rows = $derived(other ? compareStacks(app.snapshot, other.state) : []);
  const about = (s: SavedStack) => { const r = compute(s.state); return r.ready ? `Grade ${r.grade}, p95 ${r.p95} ms, ${money(r)} a month` : 'No backend yet'; };
  const save = (e: SubmitEvent) => { e.preventDefault(); app.save(name); name = ''; };
  const btn = 'rounded-md border border-line-hi px-3 py-2 text-xs text-mute hover:border-fg hover:text-fg lg:py-1.5';
</script>

<Modal title="My stacks" onclose={() => (app.stacksOpen = false)}>
  <section>
    <form class="flex gap-2" onsubmit={save}>
      <input bind:value={name} maxlength="60" placeholder="Name this stack" aria-label="Stack name" disabled={app.isEmpty} class="min-w-0 flex-1 rounded-md border border-line-hi bg-bg px-3 py-2 text-sm placeholder:text-dim focus:border-fg focus:outline-none disabled:opacity-40" />
      <button class="rounded-md bg-fg px-4 py-2 text-[13px] font-semibold text-bg disabled:opacity-40" disabled={app.isEmpty}>Save current</button>
    </form>
    <p class="hint mt-2">Saved in this browser only. To compare, save the current stack, change it, then press Compare.</p>
  </section>
  {#if app.saved.length}
    <ul class="space-y-2.5">
      {#each app.saved as s (s.id)}
        <li class="rounded-lg border bg-bg p-3.5 {against === s.id ? 'border-fg' : 'border-line'}">
          <p class="break-words text-sm font-medium">{s.name}</p><p class="hint mt-0.5">{about(s)}</p>
          <div class="mt-3 flex flex-wrap gap-2">
            <button class={btn} onclick={() => app.openSaved(s.id)}>Open</button>
            <button class={btn} aria-pressed={against === s.id} disabled={app.isEmpty} onclick={() => (against = against === s.id ? null : s.id)}>{against === s.id ? 'Hide comparison' : 'Compare'}</button>
            <button class={btn} onclick={() => app.share(JSON.parse(JSON.stringify(s.state)), s.name)}>Copy link</button>
            <button class="{btn} {confirming === s.id ? 'border-red-400 text-red-400' : ''}" onblur={() => (confirming = null)} onclick={() => { if (confirming === s.id) { app.removeSaved(s.id); if (against === s.id) against = null; } else confirming = s.id; }}>{confirming === s.id ? 'Delete for good' : 'Delete'}</button>
          </div>
          {#if against === s.id}
            <div class="mt-4 overflow-x-auto">
              <table class="w-full text-left text-[13px]">
                <thead><tr class="text-xs text-dim"><th class="py-1.5 pr-3 font-normal"><span class="sr-only">Measure</span></th><th class="py-1.5 pr-3 font-normal">Current</th><th class="py-1.5 font-normal">{s.name}</th></tr></thead>
                <tbody>
                  {#each rows as r (r.key)}
                    <tr class="border-t border-line align-top"><th class="py-2 pr-3 font-normal text-mute">{r.label}{#if r.better === 'close'}<span class="hint block">too close to call</span>{:else if r.confidence < 1 && r.better !== 'same'}<span class="hint block">{Math.round(r.confidence * 100)}% sure</span>{/if}</th>
                      <td class="num py-2 pr-3 {r.better === 'a' ? 'font-semibold text-emerald-300' : ''}">{r.a}{#if r.better === 'a'}<span class="sr-only"> (better)</span>{/if}</td><td class="num py-2 {r.better === 'b' ? 'font-semibold text-emerald-300' : ''}">{r.b}{#if r.better === 'b'}<span class="sr-only"> (better)</span>{/if}</td></tr>
                  {/each}
                </tbody>
              </table>
              <p class="hint mt-2">Green is better. Each stack uses its own traffic and settings.</p>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="hint rounded-lg border border-dashed border-line p-6 text-center">Nothing saved yet.</p>
  {/if}
</Modal>
