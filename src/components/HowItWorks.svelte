<script lang="ts">
  import { app } from '../lib/store.svelte';
  import Modal from './Modal.svelte';

  const steps: [string, string][] = [
    ['Describe the situation', 'Say what your app mostly does and how many people use it a day. StackForge turns that into requests per second. Add goals if you have a budget or deadline.'],
    ['Add your parts', 'Press + in the library, or drag a part into the architecture. Start with a web or mobile client, then add a backend, database and hosting.'],
    ['Set how they work together', 'Choose the main backend, what each other service does, how many replicas run, and which host they run on.'],
    ['Read the results', 'The large number is the estimate, and the range under it is where the real value will likely land. Insights point out problems, some with a one-tap fix.'],
    ['Compare options', 'Save a stack in My stacks, change something, then compare the two. Differences too small to trust are marked too close to call.'],
    ['Size it and export', 'Auto-size suggests replicas for your traffic. Export gives you JSON, Markdown, a starter docker-compose.yml or a link. The Diagram view saves as an image.'],
  ];
  const uses: [string, string][] = [
    ['Main calls it and waits', 'The answer is needed before replying, such as a payment check. Adds to response time.'],
    ['Main calls it in parallel', 'Several services are called at once. Only the slowest one counts.'],
    ['Background jobs', 'Work that can finish later, such as emails or image resizing. Needs a message broker.'],
    ['Gets its own traffic', 'Users or webhooks reach it directly, such as an admin API. It takes a share of all requests and has its own latency.'],
  ];
  const terms: [string, string][] = [
    ['p50 / p95 / p99', 'Half, 95% or 99% of requests finish within this time. p95 shows what slower requests feel like.'],
    ['RPS', 'Requests per second. Capacity is the most your slowest part can handle.'],
    ['TTFB', 'Time until the first byte of the response arrives.'],
    ['LCP', 'Time until the main content of a web page is visible. Aim for 2.5 s or less.'],
    ['INP', 'How quickly a web page reacts to a tap or click. Aim for 200 ms or less.'],
    ['Cold start', 'Extra wait when a serverless host has to start your code first.'],
    ['Grade', 'S to D, from p95 latency and capacity together.'],
  ];
</script>

{#snippet list(rows: [string, string][])}
  <dl class="mt-3 divide-y divide-line rounded-lg border border-line bg-bg">
    {#each rows as [name, text] (name)}
      <div class="gap-4 px-3.5 py-2.5 sm:grid sm:grid-cols-[170px_1fr]"><dt class="text-[13px] font-medium">{name}</dt><dd class="text-[13px] text-mute">{text}</dd></div>
    {/each}
  </dl>
{/snippet}

<Modal title="How it works" onclose={() => (app.helpOpen = false)}>
      <p class="text-sm text-mute">StackForge estimates how fast a web or mobile stack will be, how much traffic it can take, what it costs, and how long it takes to build.</p>
      <ol class="space-y-3.5">
        {#each steps as [name, text], i (name)}
          <li class="flex gap-3.5"><span class="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-hi text-xs">{i + 1}</span>
            <div><h3 class="text-sm font-medium">{name}</h3><p class="mt-0.5 text-[13px] text-mute">{text}</p></div></li>
        {/each}
      </ol>
      <section>
        <h3 class="text-sm font-semibold">More than one backend</h3>
        <p class="mt-1 text-[13px] text-mute">The one marked Main receives user requests. Press Make main on another to switch. For the rest, choose how each is used:</p>
        {@render list(uses)}
      </section>
      <section>
        <h3 class="text-sm font-semibold">Your own CPU and workload</h3>
        <p class="mt-1 text-[13px] text-mute">Not sure what to get? The Scale tab shows the CPU and memory you need, and one tap applies it. To enter your own, add Custom Server under Hosting, or change the CPU on any server host, and enter cores, clock speed and CPU type. Speed is clock / 3 GHz x work per clock. Choose Custom under the workload to set reads, queries, your code's CPU time and response size.</p>
      </section>
      <section>
        <h3 class="text-sm font-semibold">What the numbers mean</h3>
        {@render list(terms)}
      </section>
      <section>
        <h3 class="text-sm font-semibold">How far to trust them</h3>
        <p class="mt-1 text-[13px] text-mute">These are estimates from a model, not benchmarks. A component's speed is a typical figure, and presets leave out your own code's CPU time. Open How these were worked out under the results to see the sums. Use them to compare options, then load-test the real thing. Prices are approximate, so check the provider before you commit. Your stack is saved only in this browser.</p>
      </section>
</Modal>
