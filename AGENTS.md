```
# StackForge — Visual Tech Stack Architect & Performance Estimator

## 1. Project Overview
StackForge is a single-page, dark-mode, high-contrast monochromatic web application where developers design the stack behind a **web or mobile product** via **drag-and-drop** (plus one-click add), pick a hosting target, and receive **real-time engineering estimates** for:
- Request latency (TTFB, p50, p95, p99), throughput (RPS), cold starts, and bundle size / LCP
- **Cache behavior** (hit-rate weighted read latency)
- **Message queue / event-driven behavior** (async write ACK decoupling & burst smoothing)
- **Visual request waterfall** and **concurrency load curve** (`Latency vs. Concurrent Users`)
- **Development time & team complexity** (MVP build duration, DX score, RAM/CPU footprint, DevOps overhead)
- Exportable configs (`JSON`, `Markdown`, `docker-compose.yml`, and optional `lazystack` CLI command)

**Target Aesthetic:** Dark mode, high-contrast monochromatic (`#0a0a0a` / `#141414` / `#262626` / `#fafafa`), crisp monospace readouts for metrics, zero visual clutter.

---

## 2. Architecture & Technical Constraints
- **Deliverable:** Self-contained web app (`index.html` or clean Vite + React + TypeScript + Tailwind SPA — keep data strictly separated in `src/data/catalog.ts` if multi-file, or clean top-level constants if single-file).
- **Zero omissions:** Every single language, framework, database, broker, cloud service, and admin UI listed in Section 6 **must** be present in the catalog. Add a live **Catalog Counter** badge in the sidebar showing the exact total count so coverage is verifiable at a glance.
- **No backend:** a static site. All computation, storage and sharing happens in the browser.
- **State:** Persist the current stack, workload profile, cache hit rate, team size, and hosting selection in `localStorage`.
- **Interactions:**
  - Drag-and-drop components from the searchable, categorized sidebar into pipeline slots (`Frontend / Client`, `Full-Stack / Meta`, `Backend API`, `Workers / Scripts`, `Cache`, `Database / Storage`, `Search`, `Message Broker / Workflow`, `Auth / DevTools / Admin UI`, `Reverse Proxy / Ingress`, `Hosting`).
  - One-click `+` button fallback on every item for fast building.
  - **Instances and microservices:** every compute and data component has a replica count (hosting entries have a node count). Several Backend API entries model microservices, each with a name, calls-per-request and how it is used.
  - **Main and secondary backends:** the first Backend API entry is always the main one; `Make main` moves another entry to the front, so there is never zero or two. A secondary is called by the main and waited on, called in parallel, fed background jobs through a broker, or gets its own public traffic. Own traffic is a share of the target RPS taken from the main backend (which keeps at least 10%), and is reported as a separate public endpoint with its own latency and uptime. All services share the first database. Exports keep internal services off the host network.
  - **Multi-provider placement:** several hosting providers (Vercel, Render, AWS, Google Cloud, Azure, Fly.io, Hetzner, and so on) can be selected; each component picks which one it runs on. Calls between providers pay a cross-provider hop and egress cost.
  - **Full-stack apps and replicas:** several Full-Stack entries are allowed (for example Laravel plus Next.js); each has a traffic share and its own replicas. Replicas need a load balancer: platform hosts provide one, bare VPS hosts need a reverse proxy. Stateful frameworks warn about shared sessions and uploads.
  - **Clients:** several client apps are allowed (web, mobile), each with a share of users. Mobile clients add cellular latency and a wider tail, are not placed on a host, and report app screen ready time instead of LCP.
  - **Phone layout:** below 1024px the app uses a bottom tab bar (Library, Build, Results) with a live results strip; adding is by tap.
  - **Target load:** a numeric RPS input and slider drive per-component utilisation, p95 at target load, and Auto-size.
  - No presets: the app starts empty and the user builds the stack from scratch.

---

## 3. Performance & Computation Model
Do **not** use naive flat addition (`fwMs + dbMs + hostMs`). Implement a deterministic pipeline engine (`engine.ts`) driven by:

### Controls
- **Workload Profile:** `CRUD` | `Read-Heavy` | `Write-Heavy / Event-Driven` | `Search` | `Realtime`, each with a plain-language description, or `Custom` (read share, database queries per request, CPU ms of the user's own code, response KB). Presets count framework CPU only.
- **Traffic:** people (daily users x actions x requests per action / 86,400 x peak factor) or a direct RPS value. The estimates use the peak.
- **Goals (optional):** monthly cost, p95 and weeks. Each is Met, At risk (the estimate fits but its range does not) or Missed.
- **Hosting type:** Serverless, PaaS, Containers, VPS or Bare metal. Each explains itself, lists its providers, and (except serverless) offers `Your own size`. The type sets load balancing and ops effort. Serverless hosts report peak copies and memory per copy instead of a server size.
- **Hardware:** any non-serverless host can take the user's own cores, clock, work per clock (IPC), SMT, memory and price; `Custom Server` starts that way.
- **User Network:** `Typical mix` | `Wi-Fi` | `5G` | `4G` | `Slow 3G` (drives load time for every client)
- **Cache Hit Rate Slider:** `0% – 95%` (active when a cache component is in the stack)
- **Team Size / Experience:** `Solo Dev` | `Small Team (2-4)` | `Senior Systems Team`
- **Hosting Region Mode:** `Same-Region VPC` | `Cross-Region / Serverless` | `Edge / Distributed`

### Core Equations
1. **Effective Read Latency (with Cache):**
   ```text
   effectiveReadMs = (hitRate * cacheLatencyMs) + ((1 - hitRate) * dbReadLatencyMs)

```

* Multiple caches use the fastest tier (`Dragonfly` / `Redis` / `Valkey` / `Memcached`).
* If no cache is present, `hitRate = 0`.

2. **Write Path & Message Queues (MQ):**
* Without a broker: `writeLatencyMs = dbWriteLatencyMs + serializationMs`
* With a broker (`RabbitMQ`, `Kafka`, `Redpanda`, `NATS`, `Mosquitto`, `Temporal`):
* Synchronous HTTP response drops to `ackLatencyMs` (broker ingest) instead of blocking on downstream DB/worker execution.
* Burst concurrency multiplier increases (flattens p95/p99 spikes under `Write-Heavy / Event-Driven` load).




3. **Search Engines (Workload-Gated):**
* `Meilisearch`, `Typesense`, `OpenSearch`, `Elasticsearch 9` only enter the hot path under the `Search` workload; otherwise they add RAM and no read penalty.


4. **Network Hops & Cold Starts:**
* Add per-hop RTT penalty based on hosting topology (`Same-Region VPC`: ~1–2ms, `Cross-Region`: ~25–60ms, `Edge`: ~5–15ms to origin when bypassing cache).
* Model cold start penalties (`p99` spike) strictly for serverless/scale-to-zero hosts based on runtime startup weight (e.g., `JVM/Spring Boot` > `Node/Python` > `Go` > `Rust/Zig/Wasm/Cloudflare Workers`).


5. **Concurrency Degradation Curve:**
* Compute latency across concurrent user steps `[10, 50, 100, 500, 1000, 5000, 10000]`.
* Each runtime has a `concurrencyEfficiency` factor and `saturationPoint` (e.g., Go/Rust/Elixir/C++/Zig/Actix/Fiber stay flat far longer than sync WSGI Python/PHP/SQLite).


6. **Admin UIs & Dev Tools:**
* Zero production latency impact.
* Add to **Total RAM/CPU Footprint (MB)** and **DX / Observability Score**.



---

7. **Server sizing (`sizing.ts`):** for each server host (or a new one, if none is chosen) the app recommends the smallest standard core count that keeps every component at or under 70% at the target load, trying replicas where needed, and memory for all components plus 300 MB for the system and 20% spare. One tap applies it.

8. **CPU model:** `coreSpeed = (GHz / 3.0) * IPC`, where 1.0 is a typical 2017-era cloud vCPU. SMT adds 25%. `rpsPerCore = coreSpeed / (1 / frameworkRps + cpuMs / 1000)`. Single-threaded runtimes use one core per replica; others scale to 8 cores, then by the Universal Scalability Law. One replica never spans nodes. Each server's CPU is its own limit, `cores * nodes / sum(core-seconds per request)` over everything placed on it, so components share CPU by work done and idle ones cost nothing.

9. **Queueing (`queueing.ts`):** latency at the target load uses an M/M/c queue (Erlang C) at each component on the request path: the worst one adds its p95 wait, the rest their mean. At or above 100% there is no steady state and the result is Overloaded. The concurrent-users curve uses the closed-form Schweitzer solution of mean value analysis (closed system, 2 s between requests), so it stays finite.

10. **Ranges (`range.ts`):** every estimate shows its actual value and a likely range: the 10th to 90th percentile of 100 Latin hypercube samples over CPU cost, data latency, data capacity, network, tail and effort (log-normal). Samples are seeded by component, so results are repeatable and a comparison of two stacks only reflects what differs. Differences with under 80% agreement are "too close to call".

11. **Clients:**
* Web clients are modelled by rendering mode: SPA (shell, JS, then API call), SSR (server time, then paint), static (CDN, then paint). Each reports JS size, LCP and INP against the Core Web Vitals limits (LCP 2.5 s, INP 200 ms).
* Mobile apps report app size, cold launch to first data, and INP-style responsiveness does not apply.
* Clients are estimated even when no backend is selected.

---

## Scope
Web and mobile products only. Local AI, vector and OLAP / time-series databases, and desktop-only and game toolkits are out of scope. Niche and experimental languages, frameworks and databases stay in.

---

## 4. Required Visualizations & UI Panels

1. **Performance Grade Card:** S / A / B / C / D letter grade with TTFB, p50, p95, p99, RPS, cold start, bundle size (KB), estimated LCP, and monthly cost range.
2. **Request Waterfall / Flamegraph:** Horizontal stacked bar showing exact time breakdown:
`DNS / TLS → Edge / CDN → App Runtime → Cache Check → DB / Broker → Serialization → Browser LCP`
3. **Concurrency Load Curve Chart:** Inline SVG or Canvas line chart plotting `p95 Latency (ms)` vs. `Concurrent Users (10 → 10,000)` with a warning threshold line.
4. **Development Time & Complexity Estimator:**
* **Estimated MVP Build Time** (days/weeks), dynamically adjusted by `Team Size / Experience`.
* Driven by language verbosity, framework DX score, auth/broker/infra setup overhead, and total Docker service count.
* **Estimated RAM Footprint** (critical for VPS / homelab sizing) with hosting compatibility warnings (e.g., warning when running Elasticsearch + Kafka + Keycloak on a 1GB free-tier instance).


5. **Export Modal:** Copy/download as `JSON`, `Markdown`, `docker-compose.yml`, and a stubbed/templated `lazystack` CLI command.
6. **Architecture diagram:** a Diagram view next to Edit, generated as SVG from the stack (`diagram.ts`), with utilisation per component; saves as PNG or SVG.
7. **My stacks:** save, open, compare and delete named stacks in `localStorage`; undo and redo; share links that carry the whole stack compressed in the URL fragment. Everything loaded is sanitized.
8. **How these were worked out:** the main formulas with the current numbers filled in.
9. **How it works:** a header link opens a dialog with the steps, what each secondary-backend option means, a short glossary, and the limits of the estimates.
10. **Public endpoints:** shown in Latency when a secondary backend has its own traffic.

---

## 5. Hosting Targets to Include

Include realistic tiers with baseline RTT, cold start behavior, RAM limits, and monthly cost estimates:

* `Vercel (Edge / Serverless)`
* `Cloudflare Workers / Pages`
* `Netlify`
* `Fly.io`
* `Railway`
* `Render`
* `AWS (EC2 / ECS Fargate)`
* `AWS (Lambda + API Gateway)`
* `DigitalOcean App Platform / Droplet`
* `Hetzner VPS (Bare / Docker Compose)`
* `Self-Hosted Homelab (Linux Server / Mini PC)`
* `Kubernetes (Managed EKS / GKE)`
* `Custom Server (your own CPU)`

---

## 6. Complete Component Catalog (Must Include 100%)

### Languages & Frameworks

* **JavaScript / TypeScript:** Vanilla Node.js (http) (backend), Deno 2.0 (Native Server / Oak) (backend), Deno (Fresh Framework) (full-stack), Bun (ElysiaJS) (backend), Express (backend), Fastify (backend), NestJS (backend), Hono (backend), Next.js (App Router) (full-stack), Nuxt 3 (Vue Fullstack) (full-stack), Remix / React Router v7 (full-stack), SvelteKit (full-stack), Astro (Content & Islands) (full-stack), React 19 + Vite (frontend), React + MUI (Material UI) (frontend), Vue.js 3 + Vite (frontend), Angular 18+ (frontend), SolidJS + Vite (frontend), Qwik + Qwik City (frontend), Inferno (React-Compatible) (frontend), Ionic (Capacitor Mobile) (mobile), Capacitor (Web to Native) (mobile), React Native (Expo) (mobile), Google Apps Script (worker), AssemblyScript (Wasm) (worker), TanStack Start (React) (full-stack), SolidStart (full-stack), Lit (Web Components) (frontend), Quasar (Vite) (frontend), Svelte + Vite (frontend), Preact + Vite (frontend), Gatsby (frontend), Vike (React) (frontend), RedwoodJS (full-stack), Blitz.js (full-stack), Meteor (full-stack), Next.js + tRPC (full-stack), AdonisJS (backend), Koa (backend), Bun (Bun.serve) (backend), Eleventy (static site), Docusaurus (static site), VitePress (static site), Alpine.js + Vite (frontend), React + Tailwind + shadcn/ui (frontend), Astro Starlight (Docs) (static site), Cloudflare Workers (Hono) (backend), Browser Extension (WXT) (frontend), Nitro (UnJS) (backend), hapi (backend), Directus (headless CMS) (backend), Ember.js (Octane) (frontend), Strapi 5 (headless CMS) (backend), Payload 3 (headless CMS) (full-stack), Feathers 5 (backend), LoopBack 4 (backend), Encore.ts (backend), Modern.js (full-stack), UmiJS (frontend), Egg.js (backend), MidwayJS (backend), Hippy (mobile), Lynx (ReactLynx) (mobile), BullMQ Worker (Node.js) (worker)
* **Python:** Vanilla Python (WSGI) (backend), Python (FastAPI) (backend), Python (Django) (full-stack), Python (Flask) (backend), Reflex (Python Full-Stack UI) (full-stack), NiceGUI (Python Web UI) (full-stack), Anvil (Hosted Python Full-Stack) (full-stack), Python (Litestar) (backend), Python (Sanic) (backend), Python (Starlette) (backend), Python (Tornado) (backend), Python (Pyramid) (backend), Python (Streamlit) (full-stack), Python (Gradio) (full-stack), Python (Django Ninja) (backend), Python (Plotly Dash) (full-stack), Python (FastHTML) (full-stack), MkDocs Material (static site), Python (Quart) (backend), Python (Falcon ASGI) (backend), Python (aiohttp) (backend), Python (Bottle) (backend), Python (Robyn) (backend), Celery Worker (worker)
* **Rust:** Rust (Actix-Web) (backend), Rust (Axum) (backend), Rust (Dioxus) (frontend), Rust (Yew WebAssembly) (frontend), Rust (Leptos WebAssembly) (frontend), Rust (Poem OpenAPI) (backend), Rust (Rocket) (backend), Rust (Loco) (backend), Rust (Warp) (backend), Rust (Salvo) (backend), Rust (Topcoat) (full-stack, experimental), Laravel (Rust) (full-stack), Rust (Rune scripting) (backend)
* **Go:** Vanilla Go (net/http) (backend), Go (Gin) (backend), Go (Fiber) (backend), Go (Echo) (backend), Go (Chi Router) (backend), Go (Goravel) (backend), Hugo (static site), Go (templ + HTMX) (full-stack), Go (Beego) (backend), Go (Iris) (backend), Go (Buffalo) (backend), Go (Hertz) (backend), Go (Kitex) (backend), Go (Kratos) (backend), Laravel (Go) (full-stack), Asynq Worker (worker)
* **Java:** Vanilla Java (JDK HttpServer) (backend), Java (Spring Boot 3) (backend), Java (Quarkus) (backend), Java (Micronaut) (backend), Java (Javalin) (backend), Java (Eclipse Vert.x) (backend), Java (Jakarta EE / WildFly) (backend), Java (Vaadin Flow) (full-stack), Java (Apache Dubbo) (backend)
* **PHP:** Vanilla PHP (backend), PHP (Laravel 12) (full-stack), PHP (Symfony 7) (full-stack), PHP (Slim 4) (backend), WordPress (full-stack), PHP (CodeIgniter 4) (backend), PHP (CakePHP 5) (full-stack), Laravel + Inertia (React) (full-stack), Laravel + Livewire (full-stack), PHP (Phalcon) (backend), Laravel Horizon Worker (worker)
* **Dart:** Dart (Flutter Web & Multiplatform) (mobile), Dart (Shelf) (backend), Dart (Serverpod) (backend), Dart (Jaspr) (full-stack), Dart (Dart Frog) (backend)
* **Kotlin:** Kotlin/JS Browser Frontend (frontend), Kotlin (Ktor / Spring Boot) (backend), Android (Jetpack Compose) (mobile), Kotlin (Spring Boot) (backend)
* **Ruby:** Ruby (Ruby on Rails 7/8) (full-stack), Jekyll (static site), Ruby (Sinatra) (backend), Ruby (Hanami 2) (backend), Ruby (Roda) (backend), Sidekiq Worker (worker)
* **C#:** C# (ASP.NET Core Web API) (backend), C# (Blazor Server/WASM) (full-stack), C# (.NET MAUI) (mobile), C# (Razor Pages) (full-stack)
* **Cangjie:** Cangjie (stdx net.http) (backend), Cangjie (CJoy) (backend), Cangjie (Spire 天擎) (backend)
* **Groovy:** Groovy (Spring Boot) (backend), Groovy (Micronaut) (backend), Grails (backend)
* **Swift:** SwiftUI Apple Client (mobile), Swift (Vapor 4) (backend), Swift (Hummingbird 2) (backend)
* **C++:** C++ (Drogon Framework) (backend), C++ (Crow) (backend)
* **Goose:** Goose (Vanilla) (worker), Goose (HTTP) (backend, experimental)
* **HTML / CSS / JS:** Vanilla HTML5 / CSS3 / JS (frontend), HTMX + Modern Web (frontend)
* **R:** R (Plumber API) (backend), R (Shiny) (full-stack)
* **ArkTS:** ArkUI (HarmonyOS) (mobile)
* **Assembly:** Assembly (x86_64 NASM) (backend, experimental)
* **Bash:** Bash Shell Worker / CLI Service (worker)
* **C:** C (libmicrohttpd / POSIX) (backend)
* **Clojure:** Clojure (Ring / Kit) (backend)
* **Crystal:** Crystal (Kemal) (backend)
* **Elixir:** Elixir (Phoenix LiveView) (backend)
* **Elm:** Elm (Browser.element) (frontend)
* **Erlang:** Erlang (Cowboy) (backend)
* **F#:** F# (Giraffe) (backend)
* **Gleam:** Gleam (Wisp) (backend)
* **Haskell:** Haskell (Scotty / Servant) (backend)
* **Julia:** Julia (Genie.jl) (backend)
* **Lua:** Lua (OpenResty / Lapis) (backend)
* **MoonBit:** MoonBit (worker)
* **Nim:** Nim (HappyX) (backend)
* **Object Pascal:** Object Pascal (Free Pascal fpWeb) (backend)
* **OCaml:** OCaml (Dream) (backend)
* **Perl:** Perl (Mojolicious) (backend)
* **Scala:** Scala (Play Framework) (backend)
* **SQL:** SQL Migration & Seeder Service (worker)
* **V:** V (veb) (backend)
* **Visual Basic:** Visual Basic (ASP.NET Core) (backend)
* **Zig:** Zig (HTTP / Zap) (backend)

### Databases, Brokers & Cloud Services (41)

* **Relational (SQL):** PostgreSQL 16, MySQL 8.4 LTS, MariaDB 11, ScyllaDB (Ultra-Fast Cassandra), CockroachDB (Distributed SQL)
* **Document:** MongoDB 7, SurrealDB v2
* **Key-value:** DynamoDB Local
* **Cache:** Redis 7 (Alpine), Valkey 8 (Linux Foundation), Memcached (Distributed Cache), Dragonfly (Redis-Compatible)
* **Graph:** Neo4j Graph Database
* **Embedded:** SQLite (Embedded / Shared File)
* **Search:** Meilisearch (Instant Full-Text), OpenSearch (Search & Analytics), Typesense (Typo-Tolerant Search), Elasticsearch 9 (Single Node)
* **Object Storage:** MinIO (S3-Compatible Object Store), SeaweedFS (S3-Compatible Storage)
* **Message Brokers & Streaming:** RabbitMQ (Message Broker + GUI), Apache Kafka (Event Streaming / KRaft), Eclipse Mosquitto (MQTT Broker), Redpanda (Kafka API, no JVM), NATS (JetStream Messaging)
* **Auth & Identity (OIDC):** Keycloak (OIDC / SSO)
* **Developer Tools (Email, AWS Emulation):** Mailpit (Dev SMTP + Inbox), LocalStack (AWS Emulator)
* **Observability (OpenTelemetry):** Grafana LGTM (OpenTelemetry)
* **Workflows & Durable Jobs:** Temporal (Durable Workflows)
* **Backend as a Service (SDK client + env vars):** Firebase Emulator Suite (local), Supabase (local, via CLI), Supabase (Postgres + Auth + Realtime), Firebase (Firestore + Auth + Storage), Appwrite (Open-Source BaaS), Convex (Reactive Backend), Pocketbase (Single-Binary BaaS)
* **Managed Cloud Databases (SDK client + env vars):** PlanetScale (Serverless MySQL), Neon (Serverless Postgres), Turso (Edge SQLite / libSQL), Upstash (Serverless Redis + Kafka)

### Reverse Proxies & Ingress

* **Reverse Proxies:** Nginx, Apache httpd, Caddy, Traefik

Leaving the slot empty means no proxy; the UI offers an explicit None choice.

### Database Admin UIs

* **PostgreSQL 16:** Adminer, pgAdmin, Prisma Studio
* **MySQL 8.4 LTS:** Adminer, phpMyAdmin, Prisma Studio
* **MariaDB 11:** Adminer, phpMyAdmin, Prisma Studio
* **MongoDB 7:** Mongo Express
* **Redis 7 (Alpine):** Redis Commander
* **Valkey 8 (Linux Foundation):** Redis Commander
* **Apache Kafka (Event Streaming / KRaft):** Kafka UI
* **Redpanda (Kafka API, no JVM):** Kafka UI
* **NATS (JetStream Messaging):** NATS NUI
* **Dragonfly (Redis-Compatible):** Redis Commander

---

## 7. Implementation Checklist & Acceptance Criteria

* [ ] Every single item in Section 6 exists in the data catalog and is searchable/filterable by language, category, and type.
* [ ] Live sidebar counter confirms zero dropped items.
* [ ] Drag-and-drop and click-to-add both work smoothly with clear slot replacement/removal.
* [ ] Replicas raise capacity only where cores allow (single-threaded runtimes scale per process, nodes add cores), and a microservice call chain adds latency and tail amplification.
* [ ] A reverse proxy adds a small hop and is a capacity and availability component; replicas on a bare VPS only receive traffic when a proxy is present.
* [ ] A multi-provider layout adds cross-provider latency and egress cost, and Auto-size brings every component to 70% or less at the target load.
* [ ] Changing the **Cache Hit Rate slider** visibly updates read latency in both the metric cards and the **Request Waterfall**.
* [ ] Adding a **Message Broker** reduces synchronous write latency and flattens burst curves under `Write-Heavy / Event-Driven`.
* [ ] **Concurrency Load Curve** chart dynamically updates when switching runtimes (e.g., `Rust Axum` vs. `Python Django`).
* [ ] **Development Time** dynamically updates based on stack complexity and selected `Team Size / Experience`.
* [ ] **Export Modal** generates valid `JSON`, `Markdown`, and `docker-compose.yml` matching the selected stack and Admin UIs.

```
