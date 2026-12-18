<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { toCompose, toJSON, toLazystack, toMarkdown } from '../lib/export';

  type Fmt = 'json' | 'md' | 'compose' | 'lazystack';
  let fmt = $state<Fmt>('json');
  const tabs: [Fmt, string, string][] = [['json', 'JSON', 'stackforge.json'], ['md', 'Markdown', 'stackforge.md'], ['compose', 'docker-compose.yml', 'docker-compose.yml'], ['lazystack', 'lazystack CLI', 'lazystack.sh']];
  const text = $derived(fmt === 'json' ? toJSON(app.snapshot, app.result) : fmt === 'md' ? toMarkdown(app.snapshot, app.result) : fmt === 'compose' ? toCompose(app.snapshot) : toLazystack(app.snapshot));
  const file = $derived(tabs.find((t) => t[0] === fmt)![2]);

  const close = () => (app.exportOpen = false);
  async function copy() {
    try { await navigator.clipboard.writeText(text); app.say('Copied to clipboard'); } catch { app.say('Copy blocked by the browser'); }
  }
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = file; a.click(); URL.revokeObjectURL(a.href);
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && close()} />
<div class="fixed inset-0 z-30 flex items-stretch justify-center bg-black/70 sm:items-center sm:p-4" role="presentation" onclick={(e) => e.target === e.currentTarget && close()}>
  <div role="dialog" aria-modal="true" aria-label="Export" class="safe-top safe-bottom flex h-full w-full max-w-3xl flex-col bg-panel sm:h-auto sm:max-h-[85vh] sm:rounded-xl sm:border sm:border-line-hi">
    <div class="flex items-center justify-between px-4 pt-3">
      <h2 class="text-[15px] font-semibold">Export</h2>
      <button class="flex h-10 w-10 items-center justify-center rounded text-2xl leading-none text-dim hover:bg-line hover:text-fg" aria-label="Close" onclick={close}>&times;</button>
    </div>
    <div class="flex shrink-0 gap-2 overflow-x-auto border-b border-line px-4 pb-3 pt-2">
      {#each tabs as [k, label] (k)}
        <button class="shrink-0 whitespace-nowrap rounded-md border px-3 py-2 text-[13px] {fmt === k ? 'border-fg bg-fg font-semibold text-bg' : 'border-line text-mute hover:text-fg'}" onclick={() => (fmt = k)}>{label}</button>
      {/each}
    </div>
    <pre class="num min-h-0 flex-1 overflow-auto bg-bg p-4 text-xs leading-relaxed text-mute">{text}</pre>
    <div class="flex flex-wrap justify-end gap-2 border-t border-line p-4">
      <button class="mr-auto rounded-md border border-line-hi px-3.5 py-1.5 text-[13px] text-mute hover:text-fg" onclick={() => app.share()}>Copy share link</button>
      <button class="rounded-md border border-line-hi px-3.5 py-1.5 text-[13px] text-mute hover:text-fg" onclick={copy}>Copy</button>
      <button class="rounded-md bg-fg px-3.5 py-1.5 text-[13px] font-semibold text-bg" onclick={download}>Download {file}</button>
    </div>
  </div>
</div>
