<script lang="ts">
  import { diagram } from '../lib/diagram';
  import { app } from '../lib/store.svelte';
  const d = $derived(diagram(app.snapshot, app.result));

  function save(blob: Blob, name: string) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function png() {
    const img = new Image(), url = URL.createObjectURL(new Blob([d.svg], { type: 'image/svg+xml' }));
    const { width, height } = d;
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = width * 2; c.height = height * 2;
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? save(b, 'stackforge-diagram.png') : app.say('Could not create the image')));
    };
    img.onerror = () => { URL.revokeObjectURL(url); app.say('Could not create the image'); };
    img.src = url;
  }
  const btn = 'rounded-md border border-line-hi px-3 py-2 text-xs text-mute hover:border-fg hover:text-fg lg:py-1.5';
</script>

<div class="rounded-xl border border-line bg-panel/50 p-3">
  {#if d.nodes === 0}
    <p class="hint p-6 text-center">Add a few components and the diagram draws itself.</p>
  {:else}
    <!-- every name in the SVG is escaped in diagram.ts -->
    <div class="diagram overflow-x-auto rounded-lg" style="--min:{Math.round(d.width * 0.72)}px; --max:{d.width}px">{@html d.svg}</div>
    <div class="mt-3 flex flex-wrap items-center justify-between gap-3 px-1">
      <p class="hint min-w-0 flex-1 basis-60">Percentages show how busy each part is at {app.targetRps.toLocaleString('en-US')} RPS. Dashed lines are background work.{d.aside.length ? ` Not on the request path: ${d.aside.join(', ')}.` : ''}</p>
      <div class="flex gap-2"><button class={btn} onclick={png}>Save PNG</button><button class={btn} onclick={() => save(new Blob([d.svg], { type: 'image/svg+xml' }), 'stackforge-diagram.svg')}>Save SVG</button></div>
    </div>
  {/if}
</div>

<style>
  .diagram :global(svg) { display: block; height: auto; width: 100%; min-width: var(--min); max-width: var(--max); margin: 0 auto; }
</style>
