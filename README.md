# StackForge

Visual tech stack architect and performance estimator. Drag components into a pipeline, pick a hosting target and workload, and get live estimates for latency (TTFB, p50/p95/p99), throughput, cold starts, bundle size, cost, build time and RAM footprint. Model web and mobile clients, replicas, several full-stack apps, reverse proxies (Nginx, Apache httpd, Caddy, Traefik), a main backend with secondary services (called, background, or with their own traffic) and multi-provider layouts (Vercel, Render, AWS, Google Cloud, Azure and more), describe your traffic in daily users or RPS, enter your own CPU and workload, and let Auto-size suggest replicas and nodes. Every estimate shows a value and a likely range. Save and compare stacks, view and save the architecture diagram, share a link, or export JSON, Markdown or `docker-compose.yml`. There is no backend: it is a static site.

Built with Svelte 5, TypeScript, Vite and Tailwind. See `AGENTS.md` for the full spec.

## Develop

```sh
npm install
npm run dev      # local dev server
npm test         # engine and catalog acceptance checks
npm run check    # svelte-check
npm run build    # regenerates the catalog from AGENTS.md, then builds to dist/
```

The component catalog (`src/data/catalog.raw.ts`) is generated from Section 6 of `AGENTS.md` by `scripts/gen-catalog.mjs`, so it cannot drift from the spec. Performance profiles live in `src/data/catalog.ts`, the model in `src/lib/engine.ts`.

Estimates are a deterministic model, not benchmarks. Treat them as relative comparisons between stacks.
