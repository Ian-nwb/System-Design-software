import { RAW_ITEMS, RAW_COUNTS, type RawItem } from './catalog.raw';
import type { CatalogItem, ClientProfile, RuntimeProfile, ServiceProfile, SlotId } from './types';

// ---------------------------------------------------------------- runtimes
type R = Partial<RuntimeProfile>;
const base: RuntimeProfile = {
  baseMs: 2, rpsPerCore: 5000, coldStartMs: 300, ramMb: 100, concurrencyEfficiency: 0.7,
  saturationPoint: 4000, verbosity: 1.2, dx: 6, wasmEdge: false,
};
const rt = (o: R): RuntimeProfile => ({ ...base, ...o });

// by language group
const GROUP_RT: Record<string, RuntimeProfile> = {
  'JavaScript / TypeScript': rt({ baseMs: 1.2, rpsPerCore: 9000, coldStartMs: 250, ramMb: 90, concurrencyEfficiency: 0.8, saturationPoint: 6000, verbosity: 1.0, dx: 8, wasmEdge: true }),
  Python: rt({ baseMs: 3.5, rpsPerCore: 1500, coldStartMs: 350, ramMb: 110, concurrencyEfficiency: 0.55, saturationPoint: 1500, verbosity: 0.85, dx: 8 }),
  Rust: rt({ baseMs: 0.25, rpsPerCore: 45000, coldStartMs: 8, ramMb: 40, concurrencyEfficiency: 0.98, saturationPoint: 40000, verbosity: 1.6, dx: 5, wasmEdge: true }),
  Go: rt({ baseMs: 0.35, rpsPerCore: 35000, coldStartMs: 15, ramMb: 50, concurrencyEfficiency: 0.96, saturationPoint: 30000, verbosity: 1.1, dx: 7 }),
  Java: rt({ baseMs: 0.9, rpsPerCore: 18000, coldStartMs: 1800, ramMb: 420, concurrencyEfficiency: 0.88, saturationPoint: 15000, verbosity: 1.5, dx: 6 }),
  PHP: rt({ baseMs: 4, rpsPerCore: 1400, coldStartMs: 200, ramMb: 90, concurrencyEfficiency: 0.5, saturationPoint: 1000, verbosity: 0.9, dx: 7 }),
  Dart: rt({ baseMs: 0.9, rpsPerCore: 14000, coldStartMs: 90, ramMb: 70, concurrencyEfficiency: 0.85, saturationPoint: 9000, verbosity: 1.1, dx: 8 }),
  Kotlin: rt({ baseMs: 0.9, rpsPerCore: 17000, coldStartMs: 1500, ramMb: 380, concurrencyEfficiency: 0.88, saturationPoint: 14000, verbosity: 1.2, dx: 8 }),
  Ruby: rt({ baseMs: 5.5, rpsPerCore: 900, coldStartMs: 450, ramMb: 140, concurrencyEfficiency: 0.45, saturationPoint: 800, verbosity: 0.8, dx: 9 }),
  'C#': rt({ baseMs: 0.6, rpsPerCore: 26000, coldStartMs: 600, ramMb: 150, concurrencyEfficiency: 0.92, saturationPoint: 20000, verbosity: 1.2, dx: 8 }),
  Cangjie: rt({ baseMs: 0.5, rpsPerCore: 20000, coldStartMs: 40, ramMb: 60, concurrencyEfficiency: 0.9, saturationPoint: 15000, verbosity: 1.5, dx: 4 }),
  Groovy: rt({ baseMs: 1.5, rpsPerCore: 10000, coldStartMs: 2000, ramMb: 450, concurrencyEfficiency: 0.8, saturationPoint: 8000, verbosity: 1.1, dx: 6 }),
  Swift: rt({ baseMs: 0.5, rpsPerCore: 24000, coldStartMs: 60, ramMb: 70, concurrencyEfficiency: 0.93, saturationPoint: 18000, verbosity: 1.3, dx: 6 }),
  'C++': rt({ baseMs: 0.2, rpsPerCore: 50000, coldStartMs: 10, ramMb: 35, concurrencyEfficiency: 0.98, saturationPoint: 45000, verbosity: 2.0, dx: 3 }),
  Goose: rt({ baseMs: 1.5, rpsPerCore: 6000, coldStartMs: 120, ramMb: 70, concurrencyEfficiency: 0.7, saturationPoint: 4000, verbosity: 1.4, dx: 3 }),
  'HTML / CSS / JS': rt({ baseMs: 0.1, rpsPerCore: 60000, coldStartMs: 0, ramMb: 10, concurrencyEfficiency: 0.99, saturationPoint: 50000, verbosity: 0.7, dx: 7 }),
  R: rt({ baseMs: 8, rpsPerCore: 400, coldStartMs: 900, ramMb: 220, concurrencyEfficiency: 0.35, saturationPoint: 300, verbosity: 1.0, dx: 6 }),
  ArkTS: rt({ baseMs: 1, rpsPerCore: 8000, coldStartMs: 150, ramMb: 120, concurrencyEfficiency: 0.8, saturationPoint: 5000, verbosity: 1.3, dx: 4 }),
  Assembly: rt({ baseMs: 0.08, rpsPerCore: 90000, coldStartMs: 2, ramMb: 4, concurrencyEfficiency: 0.99, saturationPoint: 60000, verbosity: 6.0, dx: 1 }),
  Bash: rt({ baseMs: 12, rpsPerCore: 120, coldStartMs: 40, ramMb: 15, concurrencyEfficiency: 0.2, saturationPoint: 100, verbosity: 1.6, dx: 3 }),
  C: rt({ baseMs: 0.15, rpsPerCore: 60000, coldStartMs: 5, ramMb: 20, concurrencyEfficiency: 0.98, saturationPoint: 50000, verbosity: 2.6, dx: 2 }),
  Clojure: rt({ baseMs: 1.1, rpsPerCore: 12000, coldStartMs: 3500, ramMb: 480, concurrencyEfficiency: 0.85, saturationPoint: 10000, verbosity: 1.0, dx: 6 }),
  Crystal: rt({ baseMs: 0.4, rpsPerCore: 28000, coldStartMs: 12, ramMb: 45, concurrencyEfficiency: 0.93, saturationPoint: 20000, verbosity: 1.1, dx: 6 }),
  Elixir: rt({ baseMs: 0.9, rpsPerCore: 15000, coldStartMs: 400, ramMb: 140, concurrencyEfficiency: 0.97, saturationPoint: 25000, verbosity: 1.2, dx: 8 }),
  Elm: rt({ baseMs: 0.1, rpsPerCore: 50000, coldStartMs: 0, ramMb: 10, concurrencyEfficiency: 0.99, saturationPoint: 40000, verbosity: 1.4, dx: 7 }),
  Erlang: rt({ baseMs: 0.9, rpsPerCore: 14000, coldStartMs: 350, ramMb: 120, concurrencyEfficiency: 0.97, saturationPoint: 25000, verbosity: 1.5, dx: 5 }),
  'F#': rt({ baseMs: 0.7, rpsPerCore: 24000, coldStartMs: 600, ramMb: 150, concurrencyEfficiency: 0.92, saturationPoint: 18000, verbosity: 1.1, dx: 7 }),
  Gleam: rt({ baseMs: 1.0, rpsPerCore: 13000, coldStartMs: 300, ramMb: 100, concurrencyEfficiency: 0.96, saturationPoint: 20000, verbosity: 1.3, dx: 6 }),
  Haskell: rt({ baseMs: 0.8, rpsPerCore: 16000, coldStartMs: 50, ramMb: 60, concurrencyEfficiency: 0.9, saturationPoint: 12000, verbosity: 1.8, dx: 4 }),
  Julia: rt({ baseMs: 3, rpsPerCore: 2500, coldStartMs: 4000, ramMb: 300, concurrencyEfficiency: 0.6, saturationPoint: 2000, verbosity: 1.2, dx: 5 }),
  Lua: rt({ baseMs: 0.3, rpsPerCore: 30000, coldStartMs: 5, ramMb: 30, concurrencyEfficiency: 0.9, saturationPoint: 25000, verbosity: 1.1, dx: 5 }),
  MoonBit: rt({ baseMs: 0.3, rpsPerCore: 25000, coldStartMs: 6, ramMb: 25, concurrencyEfficiency: 0.95, saturationPoint: 20000, verbosity: 1.5, dx: 3, wasmEdge: true }),
  Nim: rt({ baseMs: 0.3, rpsPerCore: 32000, coldStartMs: 8, ramMb: 30, concurrencyEfficiency: 0.95, saturationPoint: 25000, verbosity: 1.2, dx: 5 }),
  'Object Pascal': rt({ baseMs: 0.5, rpsPerCore: 20000, coldStartMs: 10, ramMb: 40, concurrencyEfficiency: 0.9, saturationPoint: 15000, verbosity: 1.5, dx: 4 }),
  OCaml: rt({ baseMs: 0.5, rpsPerCore: 22000, coldStartMs: 12, ramMb: 45, concurrencyEfficiency: 0.92, saturationPoint: 16000, verbosity: 1.4, dx: 4 }),
  Perl: rt({ baseMs: 4, rpsPerCore: 1800, coldStartMs: 80, ramMb: 70, concurrencyEfficiency: 0.5, saturationPoint: 1200, verbosity: 1.2, dx: 4 }),
  Scala: rt({ baseMs: 1.0, rpsPerCore: 15000, coldStartMs: 2200, ramMb: 450, concurrencyEfficiency: 0.88, saturationPoint: 13000, verbosity: 1.4, dx: 5 }),
  SQL: rt({ baseMs: 1.5, rpsPerCore: 3000, coldStartMs: 50, ramMb: 30, concurrencyEfficiency: 0.6, saturationPoint: 1500, verbosity: 0.8, dx: 6 }),
  V: rt({ baseMs: 0.3, rpsPerCore: 30000, coldStartMs: 8, ramMb: 30, concurrencyEfficiency: 0.93, saturationPoint: 22000, verbosity: 1.2, dx: 4 }),
  'Visual Basic': rt({ baseMs: 0.7, rpsPerCore: 22000, coldStartMs: 650, ramMb: 150, concurrencyEfficiency: 0.9, saturationPoint: 16000, verbosity: 1.4, dx: 5 }),
  Zig: rt({ baseMs: 0.15, rpsPerCore: 70000, coldStartMs: 4, ramMb: 15, concurrencyEfficiency: 0.99, saturationPoint: 55000, verbosity: 2.0, dx: 3, wasmEdge: true }),
};

// per-framework overrides, first match wins
const FW_RT: [RegExp, R][] = [
  [/Bun \(ElysiaJS\)|Bun \(Bun\.serve\)|Hono|Elysia/i, { baseMs: 0.5, rpsPerCore: 28000, coldStartMs: 40, ramMb: 55, saturationPoint: 15000, concurrencyEfficiency: 0.9 }],
  [/Deno/i, { baseMs: 0.7, rpsPerCore: 20000, coldStartMs: 60, ramMb: 70, saturationPoint: 12000, concurrencyEfficiency: 0.88 }],
  [/Cloudflare Workers/i, { baseMs: 0.4, rpsPerCore: 30000, coldStartMs: 5, ramMb: 20, saturationPoint: 20000, concurrencyEfficiency: 0.95 }],
  [/Fastify|Nitro/i, { baseMs: 0.8, rpsPerCore: 14000 }],
  [/Express|Koa|hapi|Meteor|LoopBack|Egg\.js/i, { baseMs: 1.6, rpsPerCore: 6500 }],
  [/NestJS|AdonisJS|Strapi|Directus|Payload|Feathers|Midway|Encore/i, { baseMs: 2.2, rpsPerCore: 4500, ramMb: 160 }],
  [/Next\.js|Nuxt|Remix|SvelteKit|Astro|TanStack|SolidStart|Redwood|Blitz|Modern\.js|Vike|Gatsby/i, { baseMs: 2.4, rpsPerCore: 3500, ramMb: 140 }],
  [/Spring Boot/i, { baseMs: 1.2, ramMb: 480, coldStartMs: 2400 }],
  [/Quarkus|Micronaut/i, { baseMs: 0.7, ramMb: 110, coldStartMs: 350, rpsPerCore: 20000 }],
  [/Vert\.x|Javalin|Dubbo/i, { baseMs: 0.6, ramMb: 200, coldStartMs: 900, rpsPerCore: 26000 }],
  [/Jakarta EE|WildFly/i, { baseMs: 1.5, ramMb: 700, coldStartMs: 6000, rpsPerCore: 9000 }],
  [/FastAPI|Litestar|Starlette|Sanic|Quart|Falcon|aiohttp|Robyn|FastHTML/i, { baseMs: 1.8, rpsPerCore: 4200, concurrencyEfficiency: 0.7, saturationPoint: 3500 }],
  [/Django|Flask|Pyramid|Bottle|Tornado|WSGI|Streamlit|Gradio|Dash|Reflex|NiceGUI|Anvil/i, { baseMs: 5, rpsPerCore: 800, concurrencyEfficiency: 0.45, saturationPoint: 600, ramMb: 150 }],
  [/PHP \(|WordPress|Laravel \+/i, { baseMs: 6, rpsPerCore: 700, ramMb: 120 }],
  [/Rails|Hanami|Sinatra|Roda/i, { baseMs: 6, rpsPerCore: 700 }],
  [/Phoenix/i, { baseMs: 0.8, rpsPerCore: 18000 }],
  [/Blazor|Razor|MAUI/i, { baseMs: 1.2, rpsPerCore: 14000 }],
  [/Vapor|Hummingbird/i, { baseMs: 0.5, rpsPerCore: 26000 }],
  [/Actix|Axum|Poem|Salvo|Warp|Rocket|Loco/i, { baseMs: 0.2, rpsPerCore: 50000 }],
  [/Hugo|Eleventy|Docusaurus|VitePress|Starlight|MkDocs|Jekyll/i, { baseMs: 0.05, rpsPerCore: 80000, concurrencyEfficiency: 0.99, saturationPoint: 60000, ramMb: 5, coldStartMs: 0, verbosity: 0.5 }],
];

function runtimeFor(r: RawItem): RuntimeProfile {
  let p = { ...(GROUP_RT[r.group] ?? base) };
  for (const [re, o] of FW_RT) if (re.test(r.name)) { p = { ...p, ...o }; break; }
  if (/wasm|assemblyscript|moonbit|workers/i.test(r.name)) p.wasmEdge = true;
  if (r.role === 'worker') p = { ...p, rpsPerCore: p.rpsPerCore * 0.6, verbosity: p.verbosity * 0.5 };
  if (r.role === 'mobile') p = { ...p, baseMs: 0, rpsPerCore: 0, coldStartMs: 0, ramMb: 0, verbosity: p.verbosity * 1.3 };
  if (r.role === 'frontend') p = { ...p, baseMs: 0, rpsPerCore: 0, coldStartMs: 0, ramMb: 0, verbosity: p.verbosity * 0.9 };
  return p;
}

// ---------------------------------------------------------------- client kinds
export type ClientKind = 'web' | 'mobile';
/** web clients load over HTTP on every visit; mobile clients are installed and only fetch data */
export function clientKind(i: { slot: string; role: string }): ClientKind {
  return i.slot === 'frontend' && i.role === 'mobile' ? 'mobile' : 'web';
}
export type RenderMode = 'SPA' | 'SSR' | 'Static' | 'Native';
export function renderMode(i: { role: string }): RenderMode {
  return i.role === 'mobile' ? 'Native' : i.role === 'static site' ? 'Static' : i.role === 'full-stack' ? 'SSR' : 'SPA';
}
// cold launch on a mid-range phone and store download size, first match wins
const NATIVE: [RegExp, { launchMs: number; appMb: number }][] = [
  [/SwiftUI/, { launchMs: 280, appMb: 10 }], [/Jetpack Compose|ArkUI/, { launchMs: 420, appMb: 12 }], [/Flutter/, { launchMs: 480, appMb: 20 }],
  [/React Native|Lynx|Hippy/, { launchMs: 650, appMb: 28 }], [/MAUI/, { launchMs: 850, appMb: 35 }], [/Ionic|Capacitor/, { launchMs: 950, appMb: 15 }],
];
export const nativeProfile = (name: string) => NATIVE.find(([re]) => re.test(name))?.[1] ?? { launchMs: 600, appMb: 25 };

// ---------------------------------------------------------------- client bundle
const FW_CLIENT: [RegExp, ClientProfile][] = [
  [/Qwik/i, { bundleKb: 2, renderMs: 30 }], [/Svelte/i, { bundleKb: 8, renderMs: 45 }], [/Solid/i, { bundleKb: 9, renderMs: 45 }],
  [/Preact|Alpine|Inferno|Lit/i, { bundleKb: 12, renderMs: 50 }], [/HTMX|Vanilla|Elm/i, { bundleKb: 14, renderMs: 30 }],
  [/Astro|Eleventy|Hugo|Jekyll|VitePress|Docusaurus|MkDocs|Starlight/i, { bundleKb: 10, renderMs: 25 }],
  [/Vue|Nuxt|Quasar/i, { bundleKb: 38, renderMs: 80 }], [/Angular/i, { bundleKb: 150, renderMs: 140 }],
  [/Next\.js|React|Remix|Gatsby|Vike|TanStack|Redwood|Blitz|Modern\.js|Umi|Ember/i, { bundleKb: 85, renderMs: 110 }],
  [/Flutter|Compose Multiplatform/i, { bundleKb: 1900, renderMs: 420 }], [/Blazor/i, { bundleKb: 2100, renderMs: 520 }],
  [/Leptos|Yew|Dioxus|Kotlin\/JS/i, { bundleKb: 220, renderMs: 90 }],
];
function clientFor(r: RawItem): ClientProfile | undefined {
  if (!['frontend', 'full-stack', 'static site', 'mobile'].includes(r.role ?? '')) return undefined;
  if (r.role === 'mobile') return { bundleKb: 0, renderMs: 70 }; // native: no per-load download
  for (const [re, c] of FW_CLIENT) if (re.test(r.name)) return c;
  return r.role === 'static site' ? { bundleKb: 12, renderMs: 30 } : r.role === 'full-stack' ? { bundleKb: 70, renderMs: 100 } : { bundleKb: 60, renderMs: 90 };
}

// ---------------------------------------------------------------- services
const S = (readMs: number, writeMs: number, ramMb: number, setupDays: number, dx: number, maxQps: number, o: Partial<ServiceProfile> = {}): ServiceProfile =>
  ({ readMs, writeMs, ramMb, setupDays, dx, maxQps, costLo: 0, costHi: 0, dockerServices: 1, ...o });

const SVC: [RegExp, ServiceProfile][] = [
  [/^PostgreSQL/, S(1.8, 3.2, 256, 0.5, 8, 20000)], [/^MySQL/, S(1.6, 3.0, 400, 0.5, 7, 18000)], [/^MariaDB/, S(1.6, 3.0, 350, 0.5, 7, 18000)],
  [/^ScyllaDB/, S(0.7, 0.9, 1500, 1.5, 4, 150000)], [/^CockroachDB/, S(4, 9, 1200, 1.5, 6, 12000)],
  [/^MongoDB/, S(1.5, 2.5, 600, 0.5, 8, 20000)], [/^SurrealDB/, S(1.8, 2.8, 300, 0.6, 6, 15000)],
  [/^DynamoDB/, S(2, 2.5, 300, 0.5, 6, 25000)],
  [/^Redis/, S(0.35, 0.4, 60, 0.2, 9, 120000)], [/^Valkey/, S(0.35, 0.4, 60, 0.2, 9, 120000)],
  [/^Memcached/, S(0.25, 0.3, 50, 0.2, 7, 150000)], [/^Dragonfly/, S(0.2, 0.25, 80, 0.2, 8, 400000)],
  [/^Neo4j/, S(5, 8, 1500, 1.0, 6, 8000)],
  [/^SQLite/, S(0.2, 1.5, 5, 0.1, 9, 3000, { embedded: true })],
  [/^Meilisearch/, S(6, 4, 400, 0.4, 9, 3000)], [/^OpenSearch/, S(10, 6, 1500, 1.2, 6, 5000)],
  [/^Typesense/, S(4, 3, 300, 0.4, 8, 6000)], [/^Elasticsearch/, S(12, 7, 2000, 1.2, 6, 5000)],
  [/^MinIO/, S(4, 6, 300, 0.3, 8, 5000)], [/^SeaweedFS/, S(4, 6, 250, 0.5, 6, 6000)],
  [/^RabbitMQ/, S(1.5, 1.5, 250, 0.6, 7, 40000)], [/^Apache Kafka/, S(4, 4, 1000, 1.5, 5, 400000)],
  [/^Eclipse Mosquitto/, S(0.5, 0.5, 15, 0.2, 7, 100000)], [/^Redpanda/, S(2, 2, 500, 0.8, 7, 500000)], [/^NATS/, S(0.6, 0.6, 40, 0.3, 8, 600000)],
  [/^Keycloak/, S(1.2, 3, 800, 1.5, 5, 6000)], [/^Mailpit/, S(1, 1, 30, 0.1, 9, 2000)], [/^LocalStack/, S(3, 3, 600, 0.5, 7, 2000)],
  [/^Grafana LGTM/, S(0, 0, 1500, 1.0, 8, 0)], [/^Temporal/, S(3, 3, 700, 1.5, 6, 5000)],
  [/^Nginx/, S(0.25, 0.25, 25, 0.4, 7, 50000)], [/^Apache httpd/, S(0.6, 0.6, 90, 0.5, 6, 12000)],
  [/^Caddy/, S(0.35, 0.35, 45, 0.2, 9, 28000)], [/^Traefik/, S(0.45, 0.45, 90, 0.5, 8, 22000)],
  [/^Firebase Emulator/, S(3, 5, 800, 0.3, 7, 4000)],
  [/^Supabase \(local/, S(3, 5, 1500, 0.8, 8, 8000, { dockerServices: 8 })],
  [/^Supabase \(Postgres/, S(18, 25, 0, 0.3, 9, 20000, { managed: true, costLo: 0, costHi: 75, dockerServices: 0 })],
  [/^Firebase \(Firestore/, S(20, 30, 0, 0.3, 9, 30000, { managed: true, costLo: 0, costHi: 60, dockerServices: 0 })],
  [/^Appwrite/, S(4, 6, 1200, 0.6, 7, 6000, { dockerServices: 6 })],
  [/^Convex/, S(15, 20, 0, 0.2, 9, 15000, { managed: true, costLo: 0, costHi: 50, dockerServices: 0 })],
  [/^Pocketbase/, S(1, 2.5, 30, 0.1, 9, 8000, { embedded: true })],
  [/^PlanetScale/, S(12, 16, 0, 0.3, 8, 40000, { managed: true, costLo: 5, costHi: 80, dockerServices: 0 })],
  [/^Neon/, S(10, 14, 0, 0.2, 9, 20000, { managed: true, costLo: 0, costHi: 70, scaleToZero: true, dockerServices: 0 })],
  [/^Turso/, S(4, 6, 0, 0.2, 9, 25000, { managed: true, costLo: 0, costHi: 30, dockerServices: 0 })],
  [/^Upstash/, S(6, 8, 0, 0.1, 9, 30000, { managed: true, costLo: 0, costHi: 25, dockerServices: 0 })],
];
const ADMIN_RAM: Record<string, number> = { Adminer: 40, pgAdmin: 250, 'Prisma Studio': 120, phpMyAdmin: 90, 'Mongo Express': 70, 'Redis Commander': 60, 'Kafka UI': 350, 'NATS NUI': 40 };

function slotFor(r: RawItem): SlotId {
  if (r.kind === 'lang') {
    switch (r.role) {
      case 'backend': return 'backend';
      case 'full-stack': return 'fullstack';
      case 'worker': return 'workers';
      default: return 'frontend'; // frontend, static site, mobile
    }
  }
  if (r.kind === 'admin') return 'tools';
  const g = r.group;
  if (/^Reverse Proxies/.test(g)) return 'proxy';
  if (/^Cache/.test(g)) return 'cache';
  if (/^Search/.test(g)) return 'search';
  if (/Message Brokers|Workflows/.test(g)) return 'broker';
  if (/Auth|Developer Tools|Observability/.test(g)) return 'tools';
  return 'database';
}

function build(r: RawItem): CatalogItem {
  const slot = slotFor(r);
  const item: CatalogItem = { id: r.id, name: r.name, group: r.group, kind: r.kind, role: r.role ?? r.group, slot, experimental: !!r.experimental };
  if (r.kind === 'lang') { item.runtime = runtimeFor(r); item.client = clientFor(r); }
  if (r.kind === 'svc') {
    const p = SVC.find(([re]) => re.test(r.name));
    item.svc = p ? p[1] : S(3, 4, 200, 0.5, 6, 5000);
  }
  if (r.kind === 'admin') {
    item.svc = S(0, 0, ADMIN_RAM[r.name] ?? 80, 0.1, 8, 0);
    item.adminFor = r.for;
  }
  return item;
}

export const CATALOG: CatalogItem[] = RAW_ITEMS.map(build);
export const CATALOG_TOTAL = CATALOG.length;
export const CATALOG_EXPECTED = RAW_COUNTS.lang + RAW_COUNTS.svc + RAW_COUNTS.admin;
export const itemById = new Map(CATALOG.map((i) => [i.id, i]));
export const GROUPS = [...new Set(CATALOG.map((i) => i.group))];

/** Look up an item by exact name or unique prefix; throws so a typo fails loudly. */
export function find(name: string): string {
  const hit = CATALOG.filter((i) => i.name === name || i.name.startsWith(name));
  if (hit.length === 0) throw new Error(`catalog item not found: ${name}`);
  return (hit.find((i) => i.name === name) ?? hit[0]).id;
}
