<script lang="ts">
  import type { Snippet } from 'svelte';
  let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();
  const id = $props.id();
  let dialog: HTMLDialogElement;
  $effect(() => { dialog.showModal(); }); // native modal: traps focus, closes on Escape, returns focus to the opener
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} aria-labelledby={id} {onclose} onclick={(e) => e.target === dialog && dialog.close()}
  class="m-0 h-dvh max-h-none w-full max-w-none bg-panel p-0 text-fg backdrop:bg-black/70 sm:m-auto sm:h-fit sm:max-h-[85vh] sm:max-w-2xl sm:rounded-xl sm:border sm:border-line-hi">
  <div class="safe-top safe-bottom flex h-full flex-col sm:max-h-[85vh]">
    <div class="flex shrink-0 items-center justify-between border-b border-line px-5 py-3">
      <h2 {id} class="text-[15px] font-semibold">{title}</h2>
      <button class="flex h-10 w-10 items-center justify-center rounded text-2xl leading-none text-dim hover:bg-line hover:text-fg" aria-label="Close" onclick={() => dialog.close()}>&times;</button>
    </div>
    <div class="min-h-0 flex-1 space-y-7 overflow-y-auto overscroll-contain p-5">{@render children()}</div>
  </div>
</dialog>
