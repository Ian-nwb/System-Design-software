```
# StackForge — Visual Tech Stack Architect & Performance Estimator

## 1. Project Overview
StackForge is a single-page, dark-mode, high-contrast monochromatic web application where developers design a full-stack architecture via **drag-and-drop** (plus one-click add), pick a hosting target, and receive **real-time engineering estimates** for:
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
- **State:** Persist the current stack, workload profile, cache hit rate, team size, and hosting selection in `localStorage`.
- **Interactions:**
  - Drag-and-drop components from the searchable, categorized sidebar into pipeline slots (`Frontend / Client`, `Full-Stack / Meta`, `Backend API`, `Workers / Scripts`, `Cache`, `Database / Storage`, `Search / Vector / OLAP`, `Message Broker / Workflow`, `Auth / DevTools / Admin UI`, `Hosting`).
  - One-click `+` button fallback on every item for fast building.
  - 6+ instant presets (`Blazing Fast Edge`, `Go + Postgres Monolith`, `Rust Hyper-Scale`, `Classic Node + Mongo`, `AI RAG Stack`, `Zero-Budget Homelab`).

---

## 3. Performance & Computation Model
Do **not** use naive flat addition (`fwMs + dbMs + hostMs`). Implement a deterministic pipeline engine (`engine.ts`) driven by:

### Controls
- **Workload Profile:** `CRUD` | `Read-Heavy` | `Write-Heavy / Event-Driven` | `Search / Analytics` | `AI / RAG` | `Realtime`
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




3. **Specialized Engines (Workload-Gated):**
* **Search (`Meilisearch`, `Typesense`, `OpenSearch`, `Elasticsearch 9`):** Only factored into the hot path under `Search / Analytics` workload; otherwise zero read penalty (adds RAM footprint).
* **Vector / AI (`Qdrant`, `pgvector`, `Ollama`):** Only factored in under `AI / RAG` workload.
* **OLAP / Time Series (`ClickHouse`, `InfluxDB`, `TimescaleDB`):** Only factored in under `Search / Analytics` or `Write-Heavy` telemetry.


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

---

## 6. Complete Component Catalog (Must Include 100%)

### Languages & Frameworks

* **JavaScript / TypeScript:** Vanilla Node.js (http) (backend), Deno 2.0 (Native Server / Oak) (backend), Deno (Fresh Framework) (full-stack), Bun (ElysiaJS) (backend), Express (backend), Fastify (backend), NestJS (backend), Hono (backend), Next.js (App Router) (full-stack), Nuxt 3 (Vue Fullstack) (full-stack), Remix / React Router v7 (full-stack), SvelteKit (full-stack), Astro (Content & Islands) (full-stack), React 19 + Vite (frontend), React + MUI (Material UI) (frontend), Vue.js 3 + Vite (frontend), Angular 18+ (frontend), SolidJS + Vite (frontend), Qwik + Qwik City (frontend), Inferno (React-Compatible) (frontend), Ionic (Capacitor Mobile) (desktop/mobile), Capacitor (Web to Native) (desktop/mobile), Electron Desktop Client (desktop/mobile), React Native (Expo) (desktop/mobile), Google Apps Script (worker), AssemblyScript (Wasm) (worker), TanStack Start (React) (full-stack), SolidStart (full-stack), Lit (Web Components) (frontend), Quasar (Vite) (frontend), Svelte + Vite (frontend), Preact + Vite (frontend), Gatsby (frontend), Vike (React) (frontend), RedwoodJS (full-stack), Blitz.js (full-stack), Meteor (full-stack), Next.js + tRPC (full-stack), AdonisJS (backend), Koa (backend), Bun (Bun.serve) (backend), Eleventy (static site), Docusaurus (static site), VitePress (static site), Alpine.js + Vite (frontend), React + Tailwind + shadcn/ui (frontend), Astro Starlight (Docs) (static site), Cloudflare Workers (Hono) (backend), Browser Extension (WXT) (desktop/mobile), Nitro (UnJS) (backend), hapi (backend), Directus (headless CMS) (backend), Ember.js (Octane) (frontend), Strapi 5 (headless CMS) (backend), Payload 3 (headless CMS) (full-stack), Feathers 5 (backend), LoopBack 4 (backend), Encore.ts (backend), Modern.js (full-stack), UmiJS (frontend), Egg.js (backend), MidwayJS (backend), Hippy (desktop/mobile), Lynx (ReactLynx) (desktop/mobile)
* **Python:** Vanilla Python (WSGI) (backend), Python (FastAPI) (backend), Python (Django) (full-stack), Python (Flask) (backend), Reflex (Python Full-Stack UI) (full-stack), NiceGUI (Python Web UI) (full-stack), Anvil (Hosted Python Full-Stack) (full-stack), Python (Litestar) (backend), Python (Sanic) (backend), Python (Starlette) (backend), Python (Tornado) (backend), Python (Pyramid) (backend), Python (Streamlit) (full-stack), Python (Gradio) (full-stack), Python (Django Ninja) (backend), Python (Plotly Dash) (full-stack), Python (FastHTML) (full-stack), MkDocs Material (static site), Python (Quart) (backend), Python (Falcon ASGI) (backend), Python (aiohttp) (backend), Python (Bottle) (backend), Python (Robyn) (backend), Python (Taichi) (worker)
* **Rust:** Rust (Actix-Web) (backend), Rust (Axum) (backend), Rust (GPUI Desktop) (desktop/mobile), Rust (Dioxus) (frontend), Rust (Slint Desktop) (desktop/mobile), Rust (Bevy Game Engine) (desktop/mobile), Rust (Yew WebAssembly) (frontend), Rust (Leptos WebAssembly) (frontend), Tauri Desktop App (Rust + Web) (desktop/mobile), Rust (Poem OpenAPI) (backend), Rust (Rocket) (backend), Rust (Loco) (backend), Rust (Warp) (backend), Rust (Salvo) (backend), Rust (Topcoat) (full-stack, experimental), Laravel (Rust) (full-stack), Rust (Rune scripting) (backend)
* **Go:** Vanilla Go (net/http) (backend), Go (Gin) (backend), Go (Fiber) (backend), Go (Echo) (backend), Go (Chi Router) (backend), Go (Goravel) (backend), Hugo (static site), Go (templ + HTMX) (full-stack), Go (Beego) (backend), Go (Iris) (backend), Go (Buffalo) (backend), Go (Hertz) (backend), Go (Kitex) (backend), Go (Kratos) (backend), Laravel (Go) (full-stack)
* **Java:** Vanilla Java (JDK HttpServer) (backend), Java (Spring Boot 3) (backend), Java (JavaFX Desktop) (desktop/mobile), Java (Swing Desktop) (desktop/mobile), Java (Quarkus) (backend), Java (Micronaut) (backend), Java (Javalin) (backend), Java (Eclipse Vert.x) (backend), Java (Jakarta EE / WildFly) (backend), Java (Vaadin Flow) (full-stack), Java (Apache Dubbo) (backend)
* **PHP:** Vanilla PHP (backend), PHP (Laravel 12) (full-stack), PHP (Symfony 7) (full-stack), PHP (Slim 4) (backend), WordPress (full-stack), PHP (CodeIgniter 4) (backend), PHP (CakePHP 5) (full-stack), Laravel + Inertia (React) (full-stack), Laravel + Livewire (full-stack), PHP (Phalcon) (backend)
* **Dart:** Dart (Flutter Web & Multiplatform) (desktop/mobile), Dart (Shelf) (backend), Dart (Serverpod) (backend), Dart (Jaspr) (full-stack), Dart (Dart Frog) (backend)
* **Kotlin:** Kotlin/JS Browser Frontend (frontend), Kotlin (Ktor / Spring Boot) (backend), Compose Multiplatform (Desktop) (desktop/mobile), Android (Jetpack Compose) (desktop/mobile), Kotlin (Spring Boot) (backend)
* **Ruby:** Ruby (Ruby on Rails 7/8) (full-stack), Jekyll (static site), Ruby (Sinatra) (backend), Ruby (Hanami 2) (backend), Ruby (Roda) (backend)
* **C#:** C# (ASP.NET Core Web API) (backend), C# (Blazor Server/WASM) (full-stack), C# (.NET MAUI) (desktop/mobile), C# (Razor Pages) (full-stack)
* **Cangjie:** Cangjie (stdx net.http) (backend), Cangjie (CJoy) (backend), Cangjie (Spire 天擎) (backend)
* **Groovy:** Groovy (Spring Boot) (backend), Groovy (Micronaut) (backend), Grails (backend)
* **Swift:** SwiftUI Apple Client (desktop/mobile), Swift (Vapor 4) (backend), Swift (Hummingbird 2) (backend)
* **C++:** C++ (Drogon Framework) (backend), C++ (Crow) (backend)
* **Goose:** Goose (Vanilla) (worker), Goose (HTTP) (backend, experimental)
* **HTML / CSS / JS:** Vanilla HTML5 / CSS3 / JS (frontend), HTMX + Modern Web (frontend)
* **R:** R (Plumber API) (backend), R (Shiny) (full-stack)
* **ArkTS:** ArkUI (HarmonyOS) (desktop/mobile)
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

### Databases, Brokers & Cloud Services (47)

* **Relational (SQL):** PostgreSQL 16, MySQL 8.4 LTS, MariaDB 11, ScyllaDB (Ultra-Fast Cassandra), CockroachDB (Distributed SQL)
* **Document:** MongoDB 7, SurrealDB v2
* **Key-value:** DynamoDB Local
* **Cache:** Redis 7 (Alpine), Valkey 8 (Linux Foundation), Memcached (Distributed Cache), Dragonfly (Redis-Compatible)
* **Analytics (OLAP) & Time Series:** ClickHouse OLAP, InfluxDB 2 (Time Series), TimescaleDB (Postgres Time Series)
* **Graph:** Neo4j Graph Database
* **Embedded:** SQLite (Embedded / Shared File)
* **Vector:** Qdrant Vector DB (AI & Embeddings), pgvector (Postgres + Vector Search)
* **Search:** Meilisearch (Instant Full-Text), OpenSearch (Search & Analytics), Typesense (Typo-Tolerant Search), Elasticsearch 9 (Single Node)
* **Object Storage:** MinIO (S3-Compatible Object Store), SeaweedFS (S3-Compatible Storage)
* **Message Brokers & Streaming:** RabbitMQ (Message Broker + GUI), Apache Kafka (Event Streaming / KRaft), Eclipse Mosquitto (MQTT Broker), Redpanda (Kafka API, no JVM), NATS (JetStream Messaging)
* **Auth & Identity (OIDC):** Keycloak (OIDC / SSO)
* **Developer Tools (Email, AWS Emulation):** Mailpit (Dev SMTP + Inbox), LocalStack (AWS Emulator)
* **Observability (OpenTelemetry):** Grafana LGTM (OpenTelemetry)
* **Local AI:** Ollama (Local LLMs)
* **Workflows & Durable Jobs:** Temporal (Durable Workflows)
* **Backend as a Service (SDK client + env vars):** Firebase Emulator Suite (local), Supabase (local, via CLI), Supabase (Postgres + Auth + Realtime), Firebase (Firestore + Auth + Storage), Appwrite (Open-Source BaaS), Convex (Reactive Backend), Pocketbase (Single-Binary BaaS)
* **Managed Cloud Databases (SDK client + env vars):** PlanetScale (Serverless MySQL), Neon (Serverless Postgres), Turso (Edge SQLite / libSQL), Upstash (Serverless Redis + Kafka)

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
* **TimescaleDB (Postgres Time Series):** Adminer, pgAdmin
* **pgvector (Postgres + Vector Search):** Adminer, pgAdmin
* **Dragonfly (Redis-Compatible):** Redis Commander

---

## 7. Implementation Checklist & Acceptance Criteria

* [ ] Every single item in Section 6 exists in the data catalog and is searchable/filterable by language, category, and type.
* [ ] Live sidebar counter confirms zero dropped items.
* [ ] Drag-and-drop and click-to-add both work smoothly with clear slot replacement/removal.
* [ ] Changing the **Cache Hit Rate slider** visibly updates read latency in both the metric cards and the **Request Waterfall**.
* [ ] Adding a **Message Broker** reduces synchronous write latency and flattens burst curves under `Write-Heavy / Event-Driven`.
* [ ] **Concurrency Load Curve** chart dynamically updates when switching runtimes (e.g., `Rust Axum` vs. `Python Django`).
* [ ] **Development Time** dynamically updates based on stack complexity and selected `Team Size / Experience`.
* [ ] **Export Modal** generates valid `JSON`, `Markdown`, and `docker-compose.yml` matching the selected stack and Admin UIs.

```
