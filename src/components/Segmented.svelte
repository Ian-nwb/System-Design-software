<script lang="ts" generics="T extends string">
  interface Opt { value: T; label: string; sub?: string }
  let { options, value, onchange, cols = options.length, label }: { options: Opt[]; value: T; onchange: (v: T) => void; cols?: number; label: string } = $props();
</script>

<div role="radiogroup" aria-label={label} class="grid gap-1 rounded-lg border border-line bg-bg p-1" style="grid-template-columns: repeat({cols}, minmax(0, 1fr))">
  {#each options as o (o.value)}
    <button role="radio" aria-checked={value === o.value} onclick={() => onchange(o.value)}
      class="rounded-md px-2.5 py-2 text-left transition {value === o.value ? 'bg-fg text-bg' : 'text-mute hover:bg-line hover:text-fg'}">
      <span class="block text-[13px] font-medium leading-tight">{o.label}</span>
      {#if o.sub}<span class="mt-0.5 block text-[11px] leading-tight {value === o.value ? 'text-bg/60' : 'text-dim'}">{o.sub}</span>{/if}
    </button>
  {/each}
</div>
