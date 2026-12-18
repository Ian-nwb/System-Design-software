<script lang="ts">
  import type { Goals } from '../lib/engine';
  import { app } from '../lib/store.svelte';
  const fields: [keyof Goals, string, string, number][] = [['cost', 'Monthly budget', 'USD', 1e7], ['p95', 'p95 under', 'ms', 6e5], ['weeks', 'Built within', 'weeks', 1000]];
  const set = (k: keyof Goals, el: HTMLInputElement) => { const n = +el.value; const v = n > 0 ? n : undefined; if (!v) el.value = ''; app.goals = { ...app.goals, [k]: v }; };
</script>

<div>
  <p class="label mb-2">Goals <span class="font-normal text-dim">(optional)</span></p>
  <div class="grid grid-cols-1 gap-3 @sm:grid-cols-3">
    {#each fields as [k, label, unit, max] (k)}
      <label class="block min-w-0"><span class="hint mb-1 block">{label}</span>
        <span class="flex items-center rounded-md border border-line-hi bg-bg focus-within:border-fg">
          <input type="number" min="0" {max} step="any" placeholder="any" value={app.goals[k] ?? ''} onchange={(e) => set(k, e.currentTarget)} class="num w-full min-w-0 bg-transparent px-2.5 py-1.5 text-sm focus:outline-none" /><span class="hint pr-2.5">{unit}</span>
        </span></label>
    {/each}
  </div>
</div>
