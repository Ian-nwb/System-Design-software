<script lang="ts">
  let { label, value, min, max, unit = '', hint = '', onchange }: { label: string; value: number; min: number; max: number; unit?: string; hint?: string; onchange: (n: number) => void } = $props();
  function commit(el: HTMLInputElement) {
    const n = el.value.trim() === '' ? NaN : +el.value;
    const ok = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : value;
    el.value = String(ok); // show what was really used when the entry was empty or out of range
    if (ok !== value) onchange(ok);
  }
</script>

<label class="block min-w-0">
  <span class="label mb-1 block">{label}</span>
  <span class="flex items-center rounded-md border border-line-hi bg-bg focus-within:border-fg">
    <input type="number" {min} {max} step="any" {value} onchange={(e) => commit(e.currentTarget)} class="num w-full min-w-0 bg-transparent px-2.5 py-1.5 text-sm text-fg focus:outline-none" />
    {#if unit}<span class="hint shrink-0 pr-2.5">{unit}</span>{/if}
  </span>
  {#if hint}<span class="hint mt-1 block">{hint}</span>{/if}
</label>
