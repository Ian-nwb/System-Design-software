<script lang="ts">
  import { app } from './lib/store.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import Pipeline from './components/Pipeline.svelte';
  import Scenario from './components/Scenario.svelte';
  import Results from './components/Results.svelte';
  import ExportModal from './components/ExportModal.svelte';
  import HowItWorks from './components/HowItWorks.svelte';
  import StacksDialog from './components/StacksDialog.svelte';
  import SummaryBar from './components/SummaryBar.svelte';
  import BottomNav from './components/BottomNav.svelte';

  $effect(() => { app.persist(); });
  function keys(e: KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('dialog[open]')) return;
    const el = e.target as HTMLElement;
    if (el.matches('textarea, select, input:not([type=range]):not([type=checkbox])')) return; // text fields have their own undo
    const k = e.key.toLowerCase();
    if (k === 'z' || k === 'y') { e.preventDefault(); if (k === 'y' || e.shiftKey) app.redo(); else app.undo(); }
  }
  const icon = 'flex h-9 w-8 items-center justify-center rounded-md text-mute hover:bg-line hover:text-fg disabled:opacity-30 disabled:hover:bg-transparent lg:h-8';
  const show = (v: string) => (app.view === v ? '' : 'hidden') + ' lg:block';
</script>

<svelte:window onkeydown={keys} />
<div class="flex h-full flex-col">
  <header class="safe-header flex items-center gap-3 border-b border-line bg-panel px-4 py-3 max-sm:gap-2 max-sm:px-3 lg:px-5">
    <h1 class="text-[15px] font-semibold tracking-tight">StackForge</h1>
    <span class="hidden text-[13px] text-dim md:inline">Stack planner for web and mobile apps</span>
    <div class="ml-auto flex items-center gap-2">
      <button class="mr-1 whitespace-nowrap py-2 text-[13px] text-mute underline decoration-line-hi underline-offset-4 hover:text-fg hover:decoration-fg lg:mr-2" aria-haspopup="dialog" onclick={() => (app.helpOpen = true)}><span class="max-[419px]:hidden">How it works</span><span class="min-[420px]:hidden">Help</span></button>
      <button class={icon} disabled={!app.undoCount} aria-label="Undo" title="Undo (Ctrl+Z)" onclick={() => app.undo()}><svg class="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3L3 6l3 3M3 6h6.5a3.5 3.5 0 010 7H6" /></svg></button>
      <button class="{icon} max-sm:hidden" disabled={!app.redoCount} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" onclick={() => app.redo()}><svg class="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3l3 3-3 3M13 6H6.5a3.5 3.5 0 000 7H10" /></svg></button>
      <button class="rounded-md border border-line-hi px-3.5 py-2 text-[13px] max-[379px]:px-2 text-mute hover:border-fg hover:text-fg disabled:opacity-40 lg:py-1.5" onclick={() => (app.stacksOpen = true)}><span class="max-sm:hidden">My stacks</span><span class="sm:hidden">Stacks</span></button>
      <button class="rounded-md bg-fg px-4 py-2 text-[13px] max-[379px]:px-2.5 font-semibold text-bg hover:bg-white/85 lg:py-1.5" onclick={() => (app.exportOpen = true)}>Export</button>
    </div>
  </header>

  {#if app.view !== 'results'}<SummaryBar />{/if}

  <main class="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[250px_minmax(0,1fr)_340px] xl:grid-cols-[320px_minmax(0,1fr)_minmax(380px,440px)]">
    <section class="relative min-h-0 border-line lg:border-r {show('library')}"><Sidebar /></section>
    <section class="relative min-h-0 overflow-y-auto overscroll-contain px-4 py-5 lg:p-6 {show('build')}"><div class="@container mx-auto max-w-3xl space-y-6 lg:max-w-none"><Scenario /><Pipeline /></div></section>
    <section class="relative min-h-0 border-line bg-panel/30 lg:border-l {show('results')}"><Results /></section>
  </main>

  <BottomNav />

  {#if app.helpOpen}<HowItWorks />{/if}
  {#if app.stacksOpen}<StacksDialog />{/if}
  {#if app.exportOpen}<ExportModal />{/if}
  {#key app.toast}{#if app.toast}
    <div role="status" popover="manual" {@attach (el) => { el.showPopover(); }} class="pointer-events-none fixed inset-auto bottom-24 left-1/2 m-0 w-max max-w-[90vw] -translate-x-1/2 rounded-lg border border-line-hi bg-panel px-4 py-2.5 text-center text-[13px] text-fg shadow-xl lg:bottom-5">{app.toast}</div>
  {/if}{/key}
</div>
