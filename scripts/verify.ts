// Acceptance checks from AGENTS.md Section 7 plus the scaling model, run against the engine (no browser needed).
import { readFileSync } from 'node:fs';
import { CATALOG, CATALOG_EXPECTED, clientKind, find, itemById } from '../src/data/catalog';
import { defaultHardware, HOST_KINDS, HOSTS, ownServer } from '../src/data/hosting';
import type { Hardware } from '../src/data/types';
import { diagram } from '../src/lib/diagram';
import { decodeShare, encodeShare, sanitize } from '../src/lib/persist';
import { erlangC, normalQuantile, queueWait, usersWaitP95 } from '../src/lib/queueing';
import { functionSizes, resized, serverSizes } from '../src/lib/sizing';
import { checkGoals, compareStacks, ranges } from '../src/lib/range';
import { compute, customFrom, DEFAULT_TRAFFIC, emptySlots, peakRps, newEntry, suggest, type Entry, type StackState } from '../src/lib/engine';
import { toCompose, toJSON, toLazystack, toMarkdown } from '../src/lib/export';

let failed = 0;
const ok = (c: boolean, msg: string) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${msg}`); if (!c) failed++; };

type Spec = string | { id: string; o?: Partial<Entry> };
const E = (s: Spec) => (typeof s === 'string' ? newEntry(s) : newEntry(s.id, s.o));
const state = (slots: Partial<Record<keyof StackState['slots'], Spec[]>>, over: Partial<StackState> = {}): StackState => {
  const out = emptySlots();
  for (const k of Object.keys(slots) as (keyof typeof out)[]) out[k] = (slots[k] ?? []).map(E);
  return { slots: out, workload: 'read', hitRate: 0, team: 'small', topology: 'same', network: 'mix', targetRps: 500, custom: customFrom('crud'), traffic: { ...DEFAULT_TRAFFIC, mode: 'rps' }, goals: {}, ...over };
};
const base = (o: Partial<Record<keyof StackState['slots'], Spec[]>> = {}) => ({ backend: [find('Go (Chi Router)')], database: [find('PostgreSQL 16')], hosting: ['hetzner'], ...o });

// ---- catalog
const spec = readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8');
const svcLine = spec.slice(spec.indexOf('## 6.')).match(/Databases, Brokers & Cloud Services \((\d+)\)/);
ok(CATALOG.length === CATALOG_EXPECTED && CATALOG.length > 150, `catalog count ${CATALOG.length} matches spec parse`);
ok(new Set(CATALOG.map((i) => i.id)).size === CATALOG.length, 'catalog ids are unique');
ok(CATALOG.filter((i) => i.kind === 'svc' && i.group !== 'Reverse Proxies').length === Number(svcLine?.[1]), `services match the "(${svcLine?.[1]})" header`);
ok(CATALOG.every((i) => (i.kind !== 'lang' || i.runtime) && (i.kind === 'lang' || i.svc)), 'every item has a performance profile');
ok(['Nginx', 'Apache httpd', 'Caddy', 'Traefik'].every((n) => CATALOG.some((i) => i.name === n && i.slot === 'proxy')), 'reverse proxies: Nginx, Apache httpd, Caddy, Traefik');
ok(['gcp-run', 'gcp-gke', 'azure-functions', 'azure-aks', 'vercel', 'render', 'aws-lambda', 'aws-ec2'].every((id) => HOSTS.some((h) => h.id === id)), 'hosting covers Vercel, Render, AWS, Google Cloud, Azure');

// ---- spec acceptance
const withCache = base({ cache: [find('Redis 7')] });
const lo = compute(state(withCache, { hitRate: 0 })), hi = compute(state(withCache, { hitRate: 0.9 }));
ok(hi.effectiveReadMs < lo.effectiveReadMs, `hit rate 0% -> 90%: read ${lo.effectiveReadMs} -> ${hi.effectiveReadMs} ms`);
ok(hi.stages.find((s) => s.key === 'cache')!.ms > lo.stages.find((s) => s.key === 'cache')!.ms && hi.stages.find((s) => s.key === 'db')!.ms < lo.stages.find((s) => s.key === 'db')!.ms, 'waterfall cache grows, db shrinks with hit rate');
const noMq = compute(state(base(), { workload: 'write' })), mq = compute(state(base({ broker: [find('NATS')] }), { workload: 'write' }));
ok(mq.writeAckMs < noMq.writeAckMs && mq.p99 < noMq.p99 && mq.saturationUsers > noMq.saturationUsers, `broker: ack ${noMq.writeAckMs}->${mq.writeAckMs} ms, p99 ${noMq.p99}->${mq.p99} ms, burst up`);
const rust = compute(state(base({ backend: [find('Rust (Axum)')] }))), django = compute(state(base({ backend: [find('Python (Django)')] })));
ok(rust.curve.at(-1)!.p95 < django.curve.at(-1)!.p95 && django.curve.every((c, i, a) => i === 0 || c.p95 >= a[i - 1].p95), `Rust vs Django @10k users: ${rust.curve.at(-1)!.p95} vs ${django.curve.at(-1)!.p95} ms, curve monotonic`);
const srch = [find('Meilisearch')];
ok(compute(state(base({ search: srch }))).p50 === compute(state(base())).p50, 'search engine adds no read penalty outside Search workload');
ok(compute(state(base({ search: srch }), { workload: 'search' })).p50 < compute(state(base(), { workload: 'search' })).p50, 'search engine beats table scan under Search workload');
const adm = compute(state(base({ tools: [find('Adminer')] })));
ok(adm.p50 === compute(state(base())).p50 && adm.ramMb > compute(state(base())).ramMb, 'admin UI: no latency, adds RAM');
const solo = compute(state(base(), { team: 'solo' })), senior = compute(state(base(), { team: 'senior' }));
const heavy = compute(state(base({ broker: [find('Apache Kafka')], search: [find('Elasticsearch')], tools: [find('Keycloak')] }), { team: 'solo' }));
ok(senior.mvpDays < solo.mvpDays && heavy.mvpDays > solo.mvpDays, `dev time: solo ${solo.mvpDays}d, senior ${senior.mvpDays}d, heavy ${heavy.mvpDays}d`);
const tiny = compute(state(base({ hosting: ['fly'], broker: [find('Apache Kafka')], search: [find('Elasticsearch')], tools: [find('Keycloak')] })));
ok(tiny.insights.some((i) => i.level === 'bad' && /exceeds/.test(i.text)), 'RAM warning for ES + Kafka + Keycloak on a small host');

// ---- replicas and capacity
const node1 = compute(state(base({ backend: [find('Express')] })));
const node4 = compute(state(base({ backend: [{ id: find('Express'), o: { replicas: 4 } }], proxy: [find('Nginx')], hosting: [{ id: 'hetzner', o: { replicas: 4 } }] })));
ok(node4.rps > node1.rps, `Express (single-threaded): 1 replica ${node1.rps} RPS -> 4 replicas on 4 nodes ${node4.rps} RPS`);
const oneNodeMany = compute(state(base({ backend: [{ id: find('Go (Chi Router)'), o: { replicas: 8 } }], proxy: [find('Nginx')] })));
const oneGo = compute(state(base()));
ok(oneNodeMany.rps <= oneGo.rps * 1.05, `Go replicas on one node do not add CPU (${oneGo.rps} -> ${oneNodeMany.rps} RPS)`);
ok(oneNodeMany.insights.some((i) => /share fewer than one core|cores? busy/.test(i.text)), 'oversubscribed node is flagged');
const dbSolo = compute(state(base({ cache: [] }), { workload: 'read', targetRps: 30000 }));
const dbRepl = compute(state(base({ database: [{ id: find('PostgreSQL 16'), o: { replicas: 3 } }] }), { workload: 'read', targetRps: 30000 }));
ok(dbRepl.services.find((s) => s.kind === 'data')!.capRps > dbSolo.services.find((s) => s.kind === 'data')!.capRps, 'read replicas raise database capacity');

// ---- reverse proxy and load balancing
const noProxy = compute(state(base({ backend: [{ id: find('Express'), o: { replicas: 4 } }], hosting: [{ id: 'hetzner', o: { replicas: 4 } }] })));
const withNginx = compute(state(base({ backend: [{ id: find('Express'), o: { replicas: 4 } }], proxy: [find('Nginx')], hosting: [{ id: 'hetzner', o: { replicas: 4 } }] })));
ok(withNginx.rps > noProxy.rps, `bare VPS: replicas without a proxy ${noProxy.rps} RPS -> with Nginx ${withNginx.rps} RPS`);
ok(noProxy.insights.some((i) => i.level === 'bad' && /nothing load-balances/.test(i.text)), 'replicas on a bare VPS with no proxy are flagged');
const onPlatform = compute(state(base({ backend: [{ id: find('Express'), o: { replicas: 2 } }], hosting: [{ id: 'render', o: { replicas: 2 } }] })));
ok(!onPlatform.insights.some((i) => /nothing load-balances/.test(i.text)), 'managed platform load-balances replicas itself');
const px = (name: string) => compute(state(base({ proxy: [find(name)] })));
ok(px('Nginx').p50 > compute(state(base())).p50 - 0.8 && px('Apache httpd').stages.find((x) => x.key === 'proxy')!.ms > px('Nginx').stages.find((x) => x.key === 'proxy')!.ms, `proxy hop: Nginx ${px('Nginx').stages.find((x) => x.key === 'proxy')!.ms} ms < Apache ${px('Apache httpd').stages.find((x) => x.key === 'proxy')!.ms} ms`);
ok(compute(state({ ...base(), backend: [find('Rust (Axum)')], proxy: [find('Apache httpd')] }, { targetRps: 40000 })).bottleneck.endsWith('mostly Apache httpd'), 'a slow proxy becomes the bottleneck at high load');
ok(compute(state(base({ proxy: [find('Nginx')], hosting: ['vercel'] }))).insights.some((i) => /redundant hop/.test(i.text)), 'proxy on a serverless host is called redundant');
ok(compute(state(base({ backend: [{ id: find('Go (Chi Router)'), o: { replicas: 3 } }], proxy: [find('Caddy')], hosting: [{ id: 'hetzner', o: { replicas: 3 } }] }))).insights.some((i) => /single point of failure/.test(i.text)), 'single proxy in front of replicas is a single point of failure');

// ---- multiple full-stack apps and instances (Laravel and friends)
const lara = (n: number, extra: Spec[] = []) => compute(state({ fullstack: [{ id: find('PHP (Laravel 12)'), o: { name: 'shop', replicas: n } }, ...extra], database: [find('MySQL 8.4')], proxy: [find('Nginx')], hosting: [{ id: 'hetzner', o: { replicas: 4 } }] }, { targetRps: 800 }));
ok(lara(4).rps > lara(1).rps, `Laravel: 1 instance ${lara(1).rps} RPS -> 4 instances ${lara(4).rps} RPS behind Nginx`);
ok(lara(4).insights.some((i) => /sessions/.test(i.text)) && lara(4).insights.some((i) => /uploads/.test(i.text)) && lara(4).insights.some((i) => /migrations/.test(i.text)), 'Laravel replicas: shared session, upload and migration guidance');
ok(!lara(1).insights.some((i) => /sessions/.test(i.text)), 'single Laravel instance gets no session warning');
const fsTwo = state({ fullstack: [{ id: find('PHP (Laravel 12)'), o: { name: 'app', calls: 3 } }, { id: find('Next.js (App Router)'), o: { name: 'marketing', calls: 1 } }], database: [find('MySQL 8.4')], proxy: [find('Nginx')], hosting: ['hetzner'] });
const twoR = compute(fsTwo);
ok(twoR.serviceCount === 2 && twoR.insights.some((i) => /app 75%, marketing 25%/.test(i.text)), 'two full-stack apps split traffic 75/25');
ok(twoR.services.filter((x) => x.slot === 'fullstack').length === 2, 'each full-stack app gets its own capacity row');
const noRoute = compute(state({ fullstack: [find('PHP (Laravel 12)'), find('Next.js (App Router)')], database: [find('MySQL 8.4')], hosting: ['hetzner'] }));
ok(noRoute.insights.some((i) => i.level === 'warn' && /Routing between them/.test(i.text)), 'two apps on a bare VPS without a proxy get a routing warning');

// ---- web, mobile and desktop clients
const kindOfName = (n: string) => clientKind(itemById.get(find(n))!);
ok(kindOfName('Dart (Flutter') === 'mobile' && kindOfName('React Native') === 'mobile' && kindOfName('Android (Jetpack Compose)') === 'mobile' && kindOfName('SwiftUI') === 'mobile', 'Flutter, React Native, Android and SwiftUI are mobile clients');
ok(kindOfName('React 19 + Vite') === 'web', 'React is a web client');
const gone = /Ollama|Qdrant|pgvector|ClickHouse|Influx|Timescale|Electron|Tauri|Bevy|Swing|JavaFX|GPUI/;
ok(!CATALOG.some((i) => gone.test(i.name) || i.role === 'desktop/mobile'), 'AI, analytics and desktop components are out of scope');
const webOnly = compute(state(base({ frontend: [find('React 19 + Vite')] })));
const mobileMix = compute(state(base({ frontend: [find('React 19 + Vite'), { id: find('Dart (Flutter'), o: { name: 'iOS and Android', calls: 1 } }] })));
const mobileHeavy = compute(state(base({ frontend: [find('React 19 + Vite'), { id: find('Dart (Flutter'), o: { calls: 9 } }] })));
ok(mobileMix.stages[0].ms > webOnly.stages[0].ms && mobileHeavy.stages[0].ms > mobileMix.stages[0].ms, `cellular last mile: web ${webOnly.stages[0].ms} ms -> 50% mobile ${mobileMix.stages[0].ms} ms -> 90% mobile ${mobileHeavy.stages[0].ms} ms`);
ok(mobileMix.p99 / mobileMix.p50 > webOnly.p99 / webOnly.p50, 'mobile traffic widens the tail');
ok(mobileMix.clients.length === 2 && Math.abs(mobileMix.clients[1].share - 0.5) < 1e-9 && mobileMix.mobileShare === 0.5, 'client mix tracks 50/50 user share');
ok(mobileMix.insights.some((i) => /token-based auth/.test(i.text)) && mobileMix.insights.some((i) => /Push notifications/.test(i.text)) && mobileMix.insights.some((i) => /version the API/.test(i.text)), 'mobile guidance: auth, push, API versioning');
const nativeOnly = compute(state(base({ frontend: [find('SwiftUI')] })));
ok(!nativeOnly.hasWeb && nativeOnly.appReadyMs > nativeOnly.ttfb && nativeOnly.stages.at(-1)!.label === 'App screen render', 'native-only: no LCP, app screen ready time instead');
ok(mobileMix.mvpDays > webOnly.mvpDays, `mobile client adds build time (${webOnly.mvpDays} -> ${mobileMix.mvpDays}d)`);
ok(compute(state(base({ frontend: [find('React 19 + Vite'), find('Dart (Flutter'), find('SwiftUI')] }), { team: 'solo' })).insights.some((i) => /client apps for a solo developer/.test(i.text)), 'solo dev with several client apps gets a warning');

// ---- per-client load time
ok(['ScyllaDB', 'SurrealDB', 'Neo4j', 'Zig', 'Haskell', 'Gleam', 'Cangjie (CJoy)', 'Assembly', 'ArkUI', 'Rust (Topcoat)'].every((n) => !!find(n)), 'niche and experimental components are in');
const one1 = (n: string, over: Partial<StackState> = {}) => compute(state({ frontend: [find(n)] }, over)).clients[0];
ok(one1('React 19 + Vite').loadMs > 0 && !compute(state({ frontend: [find('React 19 + Vite')] })).ready, 'clients are estimated without any backend');
ok(one1('Svelte + Vite', { network: '4g' }).loadMs < one1('React 19 + Vite', { network: '4g' }).loadMs && one1('React 19 + Vite', { network: '4g' }).loadMs < one1('Angular', { network: '4g' }).loadMs, `4G LCP: Svelte ${one1('Svelte + Vite', { network: '4g' }).loadMs}, React ${one1('React 19 + Vite', { network: '4g' }).loadMs}, Angular ${one1('Angular', { network: '4g' }).loadMs} ms`);
const nets = (['wifi', '5g', '4g', '3g'] as const).map((network) => one1('React 19 + Vite', { network }).loadMs);
ok(nets.every((v, i) => i === 0 || v > nets[i - 1]), `React LCP by network (wifi, 5g, 4g, 3g): ${nets.join(', ')} ms`);
ok(one1('VitePress', { network: '4g' }).loadMs < one1('React 19 + Vite', { network: '4g' }).loadMs, 'a static site paints before a single-page app');
ok(one1('SwiftUI').loadMs < one1('Dart (Flutter').loadMs && one1('Dart (Flutter').loadMs < one1('React Native').loadMs, `launch: SwiftUI ${one1('SwiftUI').loadMs}, Flutter ${one1('Dart (Flutter').loadMs}, React Native ${one1('React Native').loadMs} ms`);
ok(compute(state({ frontend: [find('Angular')] }, { network: '3g' })).insights.some((i) => i.level !== 'info' && /LCP/.test(i.text)), 'a slow client is called out with its cause');

// ---- autosize and target load
const heavyLoad = state(base({ backend: [find('Express')], hosting: ['aws-ec2'] }), { targetRps: 12000, workload: 'read' });
const before = compute(heavyLoad);
const sg = suggest(heavyLoad);
const sized: StackState = { ...heavyLoad, slots: Object.fromEntries(Object.entries(heavyLoad.slots).map(([k, v]) => [k, v.map((e) => ({ ...e, replicas: sg.nodes[e.uid] ?? sg.replicas[e.uid] ?? e.replicas }))])) as StackState['slots'] };
const after = compute(sized);
ok(before.targetUtil > 1 && after.targetUtil < before.targetUtil, `auto-size cuts utilisation ${Math.round(before.targetUtil * 100)}% -> ${Math.round(after.targetUtil * 100)}% at 12k RPS`);
ok(compute(state(base(), { targetRps: 100 })).p95AtTarget < compute(state(base(), { targetRps: 100000 })).p95AtTarget, 'p95 at target grows with load');

// ---- microservices
const mono = compute(state(base(), { team: 'small' }));
const gw = (mode: 'sync' | 'parallel' | 'async') => compute(state({
  backend: [{ id: find('Go (Chi Router)'), o: { name: 'gateway' } }, { id: find('Go (Gin)'), o: { name: 'orders', mode } }, { id: find('Kotlin (Spring Boot)'), o: { name: 'billing', mode } }],
  database: [find('PostgreSQL 16')], hosting: ['hetzner'],
}, { team: 'small' }));
const seq = gw('sync'), par = gw('parallel'), asy = gw('async');
ok(seq.p50 > mono.p50 && seq.serviceCount === 3, `microservices add latency: ${mono.p50} -> ${seq.p50} ms (3 services)`);
ok(par.p50 < seq.p50 && asy.p50 <= par.p50, `parallel (${par.p50}) beats sequential (${seq.p50}); async (${asy.p50}) is off the critical path`);
ok(seq.p99 / seq.p50 > mono.p99 / mono.p50, 'tail latency amplifies across a call chain');
ok(seq.mvpDays > mono.mvpDays, `more services => longer build (${mono.mvpDays} -> ${seq.mvpDays}d)`);
ok(compute(state({ ...base(), backend: [find('Go (Chi Router)'), find('Go (Gin)')] }, { team: 'solo' })).insights.some((i) => /solo developer/.test(i.text)), 'solo dev with several services gets a warning');

// ---- main backend, secondary backends and own traffic
const pair = (mode: Entry['mode'], o: Partial<Entry> = {}, over: Partial<Record<keyof StackState['slots'], Spec[]>> = {}) => state({
  backend: [{ id: find('Bun (ElysiaJS)'), o: { name: 'main-api' } }, { id: find('Express'), o: { name: 'hooks', mode, ...o } }], database: [find('PostgreSQL 16')], proxy: [find('Nginx')], hosting: ['hetzner'], ...over,
}, { targetRps: 1000 });
const alone = compute(state({ backend: [{ id: find('Bun (ElysiaJS)'), o: { name: 'main-api' } }], database: [find('PostgreSQL 16')], proxy: [find('Nginx')], hosting: ['hetzner'] }, { targetRps: 1000 }));
const row = (x: ReturnType<typeof compute>, n: string) => x.services.find((v) => v.label === n)!;
const pub = compute(pair('public', { share: 0.2 }));
ok(row(pub, 'main-api').loadRps === 800 && row(pub, 'hooks').loadRps === 200, 'own traffic: 20% of 1,000 RPS goes to the secondary, 80% to the main');
ok(pub.p50 === alone.p50 && pub.chainDepth === 1 && compute(pair('sync')).p50 > alone.p50, 'own traffic does not slow the main backend; a waited-on call does');
ok(pub.endpoints.length === 2 && pub.endpoints[0].main && pub.endpoints[1].p95 > 0 && alone.endpoints.length === 1, `endpoints reported separately: main p95 ${pub.endpoints[0].p95} ms, hooks p95 ${pub.endpoints[1].p95} ms`);
ok(Math.abs(pub.availability - alone.availability) < 1e-12 && compute(pair('sync')).availability < alone.availability, 'a separate endpoint does not lower main uptime; a waited-on service does');
const calledBg = compute(pair('async', { calls: 0.1 }, { broker: [find('NATS')] }));
ok(row(calledBg, 'hooks').loadRps === 100, 'background jobs: 0.1 per request is 100 jobs/s at 1,000 RPS');
const greedy = compute(pair('public', { share: 0.9 }, { backend: [find('Bun (ElysiaJS)'), { id: find('Express'), o: { mode: 'public', share: 0.9 } }, { id: find('Fastify'), o: { mode: 'public', share: 0.9 } }] }));
ok(Math.abs(greedy.endpoints.reduce((n, e) => n + e.share, 0) - 1) < 1e-9 && Math.abs(greedy.endpoints[0].share - 0.1) < 1e-9 && greedy.insights.some((i) => /scaled down to 90%/.test(i.text)), 'shares always add to 100% and the main keeps at least 10%');
const stale = pair('sync'); stale.slots.backend[0].mode = 'public';
ok(JSON.stringify(compute(stale).endpoints) === JSON.stringify(compute({ ...stale, slots: { ...stale.slots, backend: stale.slots.backend.map((e, i) => (i ? e : { ...e, mode: 'sync' as const })) } }).endpoints), 'a promoted service ignores its old secondary settings');
ok(compute(pair('public', {}, { proxy: [] })).insights.some((i) => /no reverse proxy to route/.test(i.text)), 'own traffic on a bare VPS without a proxy is flagged');
const far = pair('public', { share: 0.2 }, { hosting: ['hetzner', 'render'] }); far.slots.backend[1].host = far.slots.hosting[1].uid;
ok(compute(far).endpoints[1].p50 > pub.endpoints[1].p50 && compute(far).egressUsd > 0 && compute(far).p50 === alone.p50, 'own-traffic service on another provider pays the trip to the shared database; the main does not');
const pubYml = toCompose(pair('public', {}, { proxy: [] })), inYml = toCompose(pair('sync', {}, { proxy: [] }));
ok(/"8080:8080"/.test(pubYml) && /"8081:8080"/.test(pubYml), 'compose: two public services get different host ports');
ok((inYml.match(/:8080"/g) ?? []).length === 1 && /expose:/.test(inYml), 'compose: an internal service is not published');
ok(/route to main-api:8080\n/.test(toCompose(pair('sync'))) && /route to main-api:8080, hooks:8080/.test(toCompose(pair('public'))), 'compose: the proxy routes only to public services');
const slsState = state({ backend: [find('Express')], database: [find('Neon')], hosting: ['vercel'] }, { targetRps: 20000 });
ok(suggest(slsState).replicas[slsState.slots.backend[0].uid] === undefined, 'auto-size leaves serverless replica counts alone');

// ---- queueing maths against known answers
const near = (a: number, b: number, tol = 1e-3) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
ok(near(erlangC(1, 0.5), 0.5) && near(erlangC(2, 0.5), 1 / 3) && near(erlangC(3, 2 / 3), 4 / 9), 'Erlang C matches the textbook values for 1, 2 and 3 servers');
ok(near(queueWait(50, 100, 1).mean, 10) && near(queueWait(50, 100, 1).p95, Math.log(10) * 20), 'M/M/1 at 50%: mean wait 10 ms, p95 wait 46 ms');
ok(queueWait(100, 100, 4).mean === Infinity && queueWait(0, 100, 4).p95 === 0, 'queue: no steady state at 100% load, no wait when idle');
// exact mean value analysis for one queue plus think time
const mva = (N: number, d: number, z: number) => { let q = 0, rr = d; for (let n = 1; n <= N; n++) { rr = d * (1 + q); q = (n * rr) / (z + rr); } return rr; };
const asMean = (N: number, d: number, z: number) => { const b = z - d * N, root = Math.sqrt(b * b + 4 * d * z); return (root - b) / 2; };
ok([[10, 10, 2000], [100, 10, 2000], [400, 10, 2000], [1000, 10, 2000]].every(([N, d, z]) => near(asMean(N, d, z), mva(N, d, z), 0.05)), 'closed-form response time is within 5% of exact mean value analysis away from the knee');
ok([1, 10, 100, 1000, 10000, 100000].map((n) => usersWaitP95(n, 30, 2000, 500)).every((v, i, a) => Number.isFinite(v) && v >= 0 && (i === 0 || v >= a[i - 1])), 'user curve is finite and never falls');
ok(near(normalQuantile(0.9), 1.28155, 1e-4) && near(normalQuantile(0.01), -2.32635, 1e-4) && Math.abs(normalQuantile(0.5)) < 1e-9, 'normal quantiles');

// ---- your own CPU
const onHw = (hw: Partial<Hardware> | undefined, be = 'Express', over: Partial<StackState> = {}, id = 'hetzner') => state({ backend: [find(be)], database: [find('PostgreSQL 16')], hosting: [{ id, o: hw ? { hw: { ...defaultHardware(HOSTS.find((h) => h.id === id)!), ...hw } } : {} }] }, over);
const stock = compute(onHw(undefined)), same = compute(onHw({}));
ok(stock.rps === same.rps && stock.p95 === same.p95 && stock.ramBudgetMb === same.ramBudgetMb, 'entering the stock hardware by hand changes nothing');
ok(near(compute(onHw({ ghz: 6 })).rps, stock.rps * 2, 0.01) && compute(onHw({ ghz: 6 })).p50 < stock.p50, 'double the clock: double the capacity of a CPU-bound app, lower latency');
ok(compute(onHw({ cores: 16 })).rps === stock.rps && compute(onHw({ cores: 4 }, 'Go (Chi Router)', { workload: 'crud' })).services[0].capRps > compute(onHw({ cores: 2 }, 'Go (Chi Router)', { workload: 'crud' })).services[0].capRps, 'more cores help Go but not a single Express process');
ok(compute(onHw({ cost: 80 })).costLo === 80 && compute(state({ backend: [find('Express')], hosting: ['vercel'] })).rps === compute(state({ backend: [find('Express')], hosting: [{ id: 'vercel', o: { hw: { cores: 64, ghz: 6, ipc: 2, smt: true, ramGb: 64, cost: 1 } } }] })).rps, 'your price is used; serverless hosts ignore custom hardware');
const goFar = compute(state({ backend: [find('Go (Chi Router)')], hosting: [{ id: 'hetzner', o: { replicas: 4 } }] })), goNear = compute(state({ backend: [find('Go (Chi Router)')], hosting: ['hetzner'] }));
ok(goFar.rps === goNear.rps, 'one replica cannot use the cores of four nodes');

// ---- what server to get
const sizeUp = (st: StackState) => { const [z] = serverSizes(st); const next = structuredClone(st); const h = next.slots.hosting.find((x) => x.uid === z.uid); if (h) h.hw = resized(h.id, h.hw, z.need); for (const l of Object.values(next.slots)) for (const e of l) if (z.replicas[e.uid]) e.replicas = z.replicas[e.uid]; return { z, next }; };
const asks = [20, 3000, 20000].map((targetRps) => sizeUp(state({ backend: [find('Express')], database: [find('PostgreSQL 16')], proxy: [find('Nginx')], hosting: ['hetzner'] }, { workload: 'crud', targetRps })));
ok(asks.every(({ z }, i) => i === 0 || z.need.cores >= asks[i - 1].z.need.cores) && asks[2].z.need.cores > asks[0].z.need.cores, `server for 20 / 3,000 / 20,000 RPS: ${asks.map(({ z }) => `${z.need.cores} cores ${z.need.ramGb} GB`).join(', ')}`);
ok(asks.every(({ z, next }) => z.blocked || (compute(next).services.every((x) => x.util <= 0.7) && serverSizes(next)[0].enough && !compute(next).insights.some((i) => i.level === 'bad'))), 'following the size advice really does fix the load, and the advice is then satisfied');
const ramHungry = sizeUp(state({ backend: [find('Express')], broker: [find('Apache Kafka')], search: [find('Elasticsearch')], tools: [find('Keycloak')], hosting: ['hetzner'] }, { targetRps: 20 }));
ok(ramHungry.z.need.ramGb > 4 && !compute(ramHungry.next).insights.some((i) => /exceeds/.test(i.text)), `Kafka + Elasticsearch + Keycloak asks for ${ramHungry.z.need.ramGb} GB`);
const noHost = serverSizes(state({ backend: [find('Express')] }, { targetRps: 20 }));
ok(noHost.length === 1 && noHost[0].isNew && serverSizes(state({ backend: [find('Express')], hosting: ['vercel'] })).length === 0 && serverSizes(state({})).length === 0, 'with no host it suggests a server; serverless and empty stacks get none');
ok(!!serverSizes(state({ backend: [find('Express')], hosting: ['hetzner'] }, { targetRps: 500000 }))[0].blocked, 'impossible loads say so instead of naming a size');

// ---- serverless, PaaS, containers, VPS, bare metal
ok((Object.keys(HOST_KINDS) as (keyof typeof HOST_KINDS)[]).every((k) => HOSTS.some((h) => h.kind === k)) && HOSTS.every((h) => h.kind && (h.kind === 'serverless') === h.serverless), 'every hosting type has providers and every provider a type');
const own = (kind: Parameters<typeof ownServer>[0]) => compute(state({ backend: [{ id: find('Express'), o: { replicas: 2 } }], hosting: [{ id: 'custom', o: { ...ownServer(kind), replicas: 1 } }] }));
ok(own('metal').rps > own('vps').rps && own('metal').hosts[0].name.startsWith('Bare metal'), 'own size: the bare metal default outperforms the VPS default');
ok(own('vps').insights.some((i) => /nothing load-balances/.test(i.text)) && !own('paas').insights.some((i) => /nothing load-balances/.test(i.text)), 'PaaS balances copies for you, a VPS does not');
const fnState = state({ backend: [find('Express')], database: [find('PostgreSQL 16')], hosting: ['aws-lambda'] }, { targetRps: 2000 });
const [fn] = functionSizes(fnState);
ok(fn.instances > 1 && fn.memoryMb >= 128 && fn.stranded.includes('PostgreSQL 16') && functionSizes(state(base())).length === 0, `serverless: ${fn.instances} copies of ${fn.memoryMb} MB at 2,000 RPS, and the database is called out`);

const lone = state({ backend: [find('Express')], hosting: ['hetzner'] }, { targetRps: 20000 }), [ls1] = serverSizes(lone);
const lonely = structuredClone(lone); lonely.slots.proxy = [newEntry(find('Caddy'))]; lonely.slots.hosting[0].hw = resized('hetzner', undefined, ls1.need); lonely.slots.backend[0].replicas = ls1.replicas[lonely.slots.backend[0].uid];
ok(ls1.addProxy && !ls1.blocked && serverSizes(lonely)[0].enough, 'a single-process app past one core is told to add copies and a proxy, and that works');

// ---- one server, shared by work done
const sharedSt = (cache: boolean, cores: number) => state({ backend: [{ id: find('Express'), o: { replicas: 8 } }, { id: find('Fastify'), o: { replicas: 8 } }], proxy: [find('Caddy')], ...(cache ? { cache: [find('Redis 7')] } : {}), hosting: [{ id: 'custom', o: { hw: { ...defaultHardware(HOSTS.find((h) => h.id === 'custom')!), cores, ramGb: 8 } } }] }, { workload: 'custom', custom: { ...customFrom('crud'), cpuMs: 8 }, targetRps: 278 });
const sh = compute(sharedSt(false, 8));
ok(near(sh.hosts[0].demandCores, 278 * 0.0163, 0.05) && / CPU, mostly (Express|Fastify)$/.test(sh.bottleneck), `two services at 8 ms each and 278 RPS keep ${sh.hosts[0].demandCores} cores busy`);
ok(compute(sharedSt(true, 8)).rps >= sh.rps, 'adding a cache never lowers capacity');
ok(serverSizes(sharedSt(false, 1))[0].need.cores === 8, 'and the advice for that load is 8 cores');

// ---- your own workload
const wlc = (c: Partial<StackState['custom']>) => compute(onHw(undefined, 'Express', { workload: 'custom', custom: { ...customFrom('crud'), ...c } }));
const preset = compute(onHw(undefined, 'Express', { workload: 'crud' }));
ok(wlc({}).p95 === preset.p95 && wlc({}).rps === preset.rps, 'switching to Custom changes nothing until you edit it');
ok(near(wlc({ cpuMs: 10 }).rps, 1000 / (1000 / 6500 + 10), 0.02), `10 ms of your own CPU per request caps one core near 100 RPS (${wlc({ cpuMs: 10 }).rps})`);
ok(wlc({ queries: 10 }).p50 > preset.p50 && wlc({ queries: 10 }).services.find((x) => x.slot === 'database')!.capRps < preset.services.find((x) => x.slot === 'database')!.capRps && wlc({ queries: 0 }).p50 < preset.p50, 'more queries per request: slower, and the database takes fewer requests');
ok(Object.values(wlc({ read: 1, queries: 0 })).every((v) => typeof v !== 'number' || !Number.isNaN(v)), 'extreme custom values give no broken numbers');

// ---- traffic from people
ok(peakRps({ mode: 'users', dailyUsers: 86400, actions: 10, requests: 1, peak: 5 }) === 50, '86,400 users x 10 requests, 5x peak = 50 RPS');

// ---- ranges, goals, comparison
const rs = onHw(undefined, 'Express', { workload: 'crud', targetRps: 1000 }), rr = compute(rs), g1 = ranges(rs, rr), g2 = ranges(rs, rr);
ok(JSON.stringify(g1) === JSON.stringify(g2), 'ranges are repeatable');
ok((['p50', 'p95', 'p99', 'rps', 'mvpDays'] as const).every((k) => g1[k][0] < rr[k] && rr[k] < g1[k][1]), `the actual value sits inside its range: p95 ${rr.p95} ms in ${g1.p95.map(Math.round).join('-')}`);
const over1 = compute({ ...rs, targetRps: 50000 });
ok(over1.overloaded && !rr.overloaded && rr.p95AtTarget >= rr.p95, 'overload is reported as overload');
const goalsOf = (goals: StackState['goals']) => checkGoals({ ...rs, goals }, rr, g1).map((x) => x.verdict).join();
ok(goalsOf({ p95: g1.p95AtTarget[1] + 50 }) === 'pass' && goalsOf({ p95: rr.p95AtTarget + 0.5 }) === 'risk' && goalsOf({ p95: 1 }) === 'miss' && goalsOf({}) === '', 'goals: met, at risk and missed');
const cmp = (a: StackState, b: StackState, k: string) => compareStacks(a, b).find((x) => x.key === k)!.better;
ok(compareStacks(rs, rs).every((x) => x.better === 'same'), 'a stack compared with itself is the same on every line');
ok(cmp(onHw(undefined, 'Rust (Axum)'), onHw(undefined, 'Ruby (Ruby on Rails'), 'rps') === 'a' && cmp(onHw({ ghz: 3.1 }), onHw({}), 'p95') === 'a', 'comparison: a clear winner, and a small gain on shared parts is still seen');

// ---- share links and untrusted input
const named = state({ backend: [{ id: find('Express'), o: { name: 'caf\u00e9 <b>' } }], hosting: ['hetzner'] }, { goals: { p95: 200 } });
const code = await encodeShare(named, 'Mine'), back = await decodeShare(code);
ok(!!back && back.name === 'Mine' && JSON.stringify(compute(back.state)) === JSON.stringify(compute(named)) && /^[\w-]+$/.test(code), `share link round trip (${code.length} characters)`);
ok((await decodeShare('not-a-link')) === null && (await decodeShare(code.slice(0, 40))) === null, 'damaged links are refused');
ok((await decodeShare(await encodeShare({ ...named, slots: { ...named.slots, backend: [{ ...named.slots.backend[0], name: 'x'.repeat(5000) }] } })))!.state.slots.backend[0].name!.length === 60, 'long names are cut');
const junk = sanitize({ slots: { backend: [{ id: find('Express'), replicas: 1e9, calls: 'x', mode: 'evil', name: 'a\n  evil: true' }, { id: 'nope' }, { id: find('PostgreSQL 16') }, null], hosting: 'x' }, hitRate: 9, targetRps: -5, workload: 'ai', custom: { cpuMs: -1, read: 7 }, traffic: { dailyUsers: null }, goals: { p95: 'x' } })!;
ok(junk.slots.backend.length === 1 && junk.slots.backend[0].replicas === 64 && junk.slots.backend[0].mode === 'sync' && !/\n/.test(junk.slots.backend[0].name!) && junk.hitRate === 0.95 && junk.targetRps === 1 && junk.workload === 'crud' && junk.custom.read === 1, 'bad input is cleaned: unknown parts dropped, numbers clamped');
ok(sanitize(null) === null && compute(sanitize({})!).grade === '-', 'empty input is handled');

// ---- diagram
const dg = diagram(named, compute(named));
ok(dg.svg.includes('&#60;b&#62;') && !dg.svg.includes('<b>'), 'diagram escapes names');
const bigState = pair('public', { share: 0.2 }, { frontend: [find('React 19 + Vite'), find('Dart (Flutter')], cache: [find('Redis 7')], broker: [find('NATS')], workers: [find('BullMQ')] });
const big = diagram(bigState, compute(bigState));
ok(big.nodes === 9 && !/NaN|undefined/.test(big.svg) && (big.svg.match(/marker-end/g) ?? []).length >= 9, `diagram: ${big.nodes} boxes, all placed and linked`);
ok([dg, big, diagram(bigState, compute({ ...bigState, targetRps: 1 }))].every((x) => !/<(?!\/?(svg|defs|marker|path|rect|g|title|text)[\s>])/.test(x.svg) && !/&(?!#\d+;)/.test(x.svg)), 'diagram is valid on its own, so it can be saved as an image');
ok(diagram(state({}), compute(state({}))).nodes === 0, 'empty diagram is handled');
const fixes = [noMq, compute(state(base(), { workload: 'read' })), compute(state(base(), { workload: 'search' })), noProxy, oneNodeMany].flatMap((x) => x.insights.flatMap((i) => (i.fix?.add ? [i.fix.add] : [])));
ok(fixes.length > 3 && fixes.every((n) => !!find(n)), 'every one-tap fix points at a real component');

// ---- multi-provider
const one = compute(state({
  backend: [find('Go (Chi Router)'), { id: find('Python (FastAPI)'), o: { name: 'ml' } }], database: [find('PostgreSQL 16')], hosting: ['render'],
}, { targetRps: 2000 }));
const split = state({
  backend: [find('Go (Chi Router)'), { id: find('Python (FastAPI)'), o: { name: 'ml' } }], database: [find('PostgreSQL 16')], hosting: ['render', 'gcp-run'],
}, { targetRps: 2000 });
split.slots.backend[1].host = split.slots.hosting[1].uid;
const two = compute(split);
ok(two.p50 > one.p50 && two.egressUsd > 0 && two.hosts.length === 2, `cross-provider call: ${one.p50} -> ${two.p50} ms, egress $${two.egressUsd}/mo, ${two.hosts.length} hosts`);
ok(two.insights.some((i) => /Multi-provider/.test(i.text)), 'multi-provider layout is called out');
const sl = compute(state(base({ hosting: ['aws-lambda'], backend: [find('Rust (Axum)')] })));
ok(sl.hosts[0].serverless && sl.rps > 0, 'serverless host autoscales without nodes');

// ---- availability
const a1 = compute(state(base())), a3 = compute(state({ ...base(), backend: [{ id: find('Go (Chi Router)'), o: { replicas: 3 } }], database: [{ id: find('PostgreSQL 16'), o: { replicas: 3 } }], hosting: [{ id: 'k8s', o: { replicas: 3 } }] }));
ok(a3.availability > a1.availability && a1.spofs.length > 0 && a3.spofs.length === 0, `availability ${(a1.availability * 100).toFixed(2)}% -> ${(a3.availability * 100).toFixed(3)}% with replicas on 3 nodes`);
const emb = compute(state({ backend: [find('Go (Gin)')], database: [{ id: find('SQLite'), o: { replicas: 2 } }], hosting: ['homelab'] }));
ok(emb.insights.some((i) => /Embedded storage/.test(i.text)), 'embedded database with replicas is flagged');

// ---- exports
const st = state({
  frontend: [find('React 19 + Vite')], backend: [{ id: find('Go (Chi Router)'), o: { name: 'gateway', replicas: 3 } }, { id: find('Go (Gin)'), o: { name: 'orders', calls: 2 } }],
  cache: [find('Redis 7')], database: [{ id: find('PostgreSQL 16'), o: { replicas: 2 } }], tools: [find('Adminer')], hosting: [{ id: 'hetzner', o: { replicas: 2 } }],
}, { workload: 'crud', hitRate: 0.6 });
const res = compute(st);
try { JSON.parse(toJSON(st, res)); ok(true, 'JSON export parses'); } catch { ok(false, 'JSON export parses'); }
const yml = toCompose(st);
ok(/postgres:16/.test(yml) && /redis:7/.test(yml) && /adminer/.test(yml) && /gateway:/.test(yml) && /replicas: 3/.test(yml), 'compose has services, replicas and named microservices');
const stp = { ...st, slots: { ...st.slots, proxy: [newEntry(find('Nginx'))] } };
const ymlp = toCompose(stp);
ok(/nginx:alpine/.test(ymlp) && /expose:/.test(ymlp) && !/"8080:8080"/.test(ymlp) && /route to gateway:8080/.test(ymlp) && !/\.\/nginx\.conf:\n/.test(ymlp.split('volumes:').pop() ?? ''), 'compose with a proxy publishes only the proxy and lists upstreams');
ok(toLazystack(stp).includes('--proxy'), 'lazystack carries the proxy');
ok(toMarkdown(st, res).includes('## Capacity at target load') && toLazystack(st).includes('lazystack init') && toLazystack(st).includes(':3@gateway'), 'markdown and lazystack exports');
ok(itemById.size === CATALOG.length, 'lookup index complete');
ok(compute(state({})).grade === '-' && !compute(state({})).ready, 'empty pipeline is handled');

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
