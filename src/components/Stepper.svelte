<script lang="ts">
  let { value, min = 1, max = 64, unit, onchange, disabled = false, auto = '' }: { value: number; min?: number; max?: number; unit: string; onchange: (n: number) => void; disabled?: boolean; auto?: string } = $props();
  const set = (n: number) => onchange(Math.max(min, Math.min(max, Math.round(n))));
</script>

<div class="flex items-center justify-between gap-2 @sm:flex-col @sm:items-end @sm:gap-1">
  <span class="hint">{unit}</span>
  {#if disabled}
    <span class="num rounded-md border border-line px-2.5 py-1.5 text-[13px] text-dim" title={auto}>auto</span>
  {:else}
    <div class="flex items-center overflow-hidden rounded-md border border-line-hi bg-bg">
      <button class="h-10 w-10 text-xl leading-none text-mute hover:bg-line hover:text-fg disabled:opacity-30 lg:h-8 lg:w-8 lg:text-lg" aria-label="Fewer {unit}" disabled={value <= min} onclick={() => set(value - 1)}>&minus;</button>
      <input type="number" {min} {max} {value} aria-label={unit} class="num h-10 w-12 bg-transparent text-center lg:h-8 lg:w-11 text-sm text-fg focus:outline-none" onchange={(e) => set(+e.currentTarget.value || min)} />
      <button class="h-10 w-10 text-xl leading-none text-mute hover:bg-line hover:text-fg disabled:opacity-30 lg:h-8 lg:w-8 lg:text-lg" aria-label="More {unit}" disabled={value >= max} onclick={() => set(value + 1)}>+</button>
    </div>
  {/if}
</div>
