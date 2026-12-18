import { CATALOG, find, itemById } from '../data/catalog';
import { defaultHardware, hostById, hostProfile, ownServer } from '../data/hosting';
import { SLOTS, type SlotId, type Network, type Team, type Topology, type Workload } from '../data/types';
import { compute, customFrom, DEFAULT_TRAFFIC, emptySlots, newEntry, peakRps, suggest, type Entry, type Fix, type Goals, type StackState, type Traffic } from './engine';
import { checkGoals, ranges } from './range';
import { functionSizes, resized, serverSizes, type ServerSize } from './sizing';
import { cleanName, decodeShare, encodeShare, sanitize } from './persist';

const KEY = 'stackforge:v3';
const SAVED = 'stackforge:saved';

export type LibraryFilter = SlotId | 'all' | 'web' | 'mobile';

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
}
function write(key: string, v: string) { try { localStorage.setItem(key, v); return true; } catch { return false; /* storage full or blocked */ } }

export interface SavedStack { id: string; name: string; at: number; state: StackState }
function loadSaved(): SavedStack[] {
  const raw = read(SAVED);
  return Array.isArray(raw) ? raw.flatMap((x) => { const state = sanitize(x?.state); return state ? [{ id: String(x.id), name: cleanName(x.name) || 'Untitled', at: Number(x.at) || 0, state }] : []; }) : [];
}

class Store {
  slots = $state<Record<SlotId, Entry[]>>(emptySlots());
  workload = $state<Workload>('crud');
  hitRate = $state(0.6);
  team = $state<Team>('small');
  topology = $state<Topology>('same');
  network = $state<Network>('mix');
  targetRps = $state(peakRps(DEFAULT_TRAFFIC));
  custom = $state(customFrom('crud'));
  traffic = $state<Traffic>({ ...DEFAULT_TRAFFIC });
  goals = $state<Goals>({});
  get componentCount() { return Object.values(this.slots).reduce((n, a) => n + a.length, 0); }
  get isEmpty() { return Object.values(this.slots).every((a) => a.length === 0); }
  dragging = $state<string | null>(null);
  toast = $state('');
  exportOpen = $state(false);
  helpOpen = $state(false);
  stacksOpen = $state(false);
  saved = $state<SavedStack[]>(loadSaved());
  undoCount = $state(0);
  redoCount = $state(0);
  private undos: string[] = [];
  private redos: string[] = [];
  private last = '';
  private lastAt = 0;
  /** which panel is visible on small screens */
  view = $state<'library' | 'build' | 'results'>('build');
  /** library type filter, shared so an empty slot can open the library pre-filtered */
  librarySlot = $state<LibraryFilter>('all');
  private timer = 0;

  snapshot = $derived<StackState>({ slots: this.slots, workload: this.workload, hitRate: this.hitRate, team: this.team, topology: this.topology, network: this.network, targetRps: this.targetRps, custom: this.custom, traffic: this.traffic, goals: this.goals });
  result = $derived(compute(this.snapshot));
  range = $derived(ranges(this.snapshot, this.result));
  sizes = $derived(serverSizes(this.snapshot));
  functions = $derived(functionSizes(this.snapshot));
  goalRows = $derived(checkGoals(this.snapshot, this.result, this.range));

  constructor() {
    const saved = sanitize(read(KEY));
    if (saved) this.apply(saved);
    window.addEventListener('hashchange', () => void this.openLink());
    void this.openLink();
  }

  apply(s: StackState) {
    this.slots = s.slots; this.workload = s.workload; this.hitRate = s.hitRate; this.team = s.team; this.topology = s.topology; this.network = s.network; this.targetRps = s.targetRps;
    this.custom = s.custom; this.traffic = s.traffic; this.goals = s.goals;
  }
  /** Called from an effect after every change: saves, and records an undo step. Changes in quick succession (a slider drag) count as one. */
  persist() {
    const now = JSON.stringify(this.snapshot);
    if (now === this.last) return;
    if (this.last) {
      if (Date.now() - this.lastAt > 600 || !this.undos.length) this.undos = [...this.undos.slice(-99), this.last];
      this.redos = [];
      this.lastAt = Date.now();
    }
    this.setLast(now);
  }
  private setLast(json: string) { this.last = json; write(KEY, json); this.undoCount = this.undos.length; this.redoCount = this.redos.length; }
  private step(from: string[], to: string[]) {
    const json = from.pop();
    if (!json) return;
    to.push(this.last);
    this.apply(JSON.parse(json));
    this.lastAt = 0;
    this.setLast(JSON.stringify(this.snapshot)); // recorded here, so the effect sees nothing new
  }
  undo() { this.step(this.undos, this.redos); }
  redo() { this.step(this.redos, this.undos); }

  // ---- saved stacks and links
  copy(): StackState { return JSON.parse(JSON.stringify(this.snapshot)); }
  private setSaved(list: SavedStack[]) {
    this.saved = list;
    if (!write(SAVED, JSON.stringify(list))) this.say('This browser is blocking storage, so it will be gone when you close the tab');
  }
  save(name: string) {
    const n = cleanName(name).trim() || `Stack ${this.saved.length + 1}`;
    this.setSaved([{ id: crypto.randomUUID?.() ?? String(Date.now() + Math.random()), name: n, at: Date.now(), state: this.copy() }, ...this.saved]);
    this.say(`Saved "${n}"`);
  }
  openSaved(id: string) {
    const x = this.saved.find((v) => v.id === id);
    if (!x) return;
    this.apply(JSON.parse(JSON.stringify(x.state)));
    this.stacksOpen = false;
    this.say(`Opened "${x.name}". Undo brings back the previous one`);
  }
  removeSaved(id: string) { this.setSaved(this.saved.filter((v) => v.id !== id)); }
  async share(state: StackState = this.copy(), name = '') {
    try {
      const url = `${location.origin}${location.pathname}#s=${await encodeShare(state, name)}`;
      await navigator.clipboard.writeText(url);
      this.say('Link copied. Anyone who opens it gets a copy of this stack');
    } catch { this.say('Could not copy the link in this browser'); }
  }
  private async openLink() {
    const code = /^#s=([\w-]+)$/.exec(location.hash)?.[1];
    if (!code) return;
    history.replaceState(null, '', location.pathname + location.search); // so a reload does not overwrite later edits
    const got = await decodeShare(code);
    if (!got) { this.say('That link is incomplete or damaged'); return; }
    if (!this.isEmpty) this.setSaved([{ id: String(Date.now()), name: 'Before opening a link', at: Date.now(), state: this.copy() }, ...this.saved]);
    this.apply(got.state);
    this.say(got.name ? `Opened "${got.name}"` : 'Opened a shared stack');
  }

  setTraffic(p: Partial<Traffic>) {
    this.traffic = { ...this.traffic, ...p };
    if (this.traffic.mode === 'users') this.targetRps = Math.min(1e7, peakRps(this.traffic));
  }
  /** Start from the numbers of whichever preset is active, so switching to Custom changes nothing by itself. */
  useCustom() {
    if (this.workload === 'custom') return;
    this.custom = customFrom(this.workload);
    this.workload = 'custom';
  }
  useSize(s: ServerSize) {
    if (s.blocked) { this.say(s.blocked); return; }
    if (s.addProxy) this.slots.proxy = [newEntry(find('Caddy'), s.isNew ? {} : { host: s.uid })];
    if (s.isNew) this.slots.hosting = [newEntry('custom', { hw: resized('custom', undefined, s.need) })];
    else this.slots.hosting = this.slots.hosting.map((e) => (e.uid === s.uid ? { ...e, hw: resized(e.id, e.hw, s.need) } : e));
    for (const d of SLOTS) if (d.id !== 'hosting') this.slots[d.id] = this.slots[d.id].map((e) => (s.replicas[e.uid] ? { ...e, replicas: s.replicas[e.uid] } : e));
    this.say(`Server set to ${s.need.cores} core${s.need.cores === 1 ? '' : 's'} and ${s.need.ramGb} GB. The price is a guess, so check it`);
  }
  hostKind(e: Entry) { return hostProfile(e.id, e.hw)?.kind; }
  addServer(kind: Parameters<typeof ownServer>[0]) {
    this.slots.hosting = [...this.slots.hosting, newEntry('custom', ownServer(kind))];
    this.say(`Added: ${hostProfile('custom', ownServer(kind).hw)!.name}`);
  }
  applyFix(f: Fix) { const s = f.resize && this.sizes.find((x) => x.uid === f.resize); if (s) this.useSize(s); else if (f.autosize) this.autosize(); else if (f.add) { this.add(find(f.add)); this.say(`${f.label.replace('Add', 'Added')}`); } }

  slotFor(id: string): SlotId | null { return hostById(id) ? 'hosting' : itemById.get(id)?.slot ?? null; }
  slotLabel(slot: SlotId) { return SLOTS.find((s) => s.id === slot)!.label; }

  /** Add into its natural slot (or the one dropped on). Single slots replace; multi slots allow repeats for services. */
  add(id: string, target?: SlotId): boolean {
    const natural = this.slotFor(id);
    if (!natural) return false;
    if (target && target !== natural) { this.say(`That component belongs in ${this.slotLabel(natural)}`); return false; }
    const def = SLOTS.find((s) => s.id === natural)!;
    const cur = this.slots[natural];
    const repeatable = ['frontend', 'backend', 'fullstack', 'workers', 'hosting', 'proxy'].includes(natural);
    if (!repeatable && cur.some((e) => e.id === id)) { this.say('Already in the pipeline'); return false; }
    const e = newEntry(id);
    if (id === 'custom') e.hw = defaultHardware(hostById(id)!);
    if (natural === 'backend' && cur.length) { e.mode = 'sync'; e.calls = 1; }
    this.slots[natural] = def.multi ? [...cur, e] : [e];
    if (this.view === 'library') this.say(`Added ${hostById(id)?.name ?? itemById.get(id)?.name}`);
    return true;
  }
  update(slot: SlotId, uid: string, patch: Partial<Entry>) {
    this.slots[slot] = this.slots[slot].map((e) => (e.uid === uid ? { ...e, ...patch } : e));
  }
  /** The first backend is the main one, so promoting a service just moves it to the front. */
  makeMain(uid: string) {
    const e = this.slots.backend.find((x) => x.uid === uid);
    if (!e) return;
    this.slots.backend = [e, ...this.slots.backend.filter((x) => x.uid !== uid)];
    this.say(`${e.name?.trim() || itemById.get(e.id)?.name} is now the main backend`);
  }
  remove(slot: SlotId, uid: string) {
    this.slots[slot] = this.slots[slot].filter((e) => e.uid !== uid);
    if (slot === 'hosting') for (const d of SLOTS) this.slots[d.id] = this.slots[d.id].map((e) => (e.host === uid ? { ...e, host: undefined } : e));
  }
  /** One-tap proxy chooser: null removes it, an id swaps the proxy (keeping its instances and placement). */
  setProxy(id: string | null) {
    const cur = this.slots.proxy;
    if (id === null) { this.slots.proxy = []; return; }
    if (cur.length > 1) { this.add(id); return; }
    const prev = cur[0];
    this.slots.proxy = [newEntry(id, { replicas: prev?.replicas ?? 1, host: prev?.host })];
  }
  clear() { this.slots = emptySlots(); this.say('Cleared. Undo brings it back'); }
  has(id: string) { return Object.values(this.slots).some((a) => a.some((e) => e.id === id)); }
  count(id: string) { return Object.values(this.slots).reduce((n, a) => n + a.filter((e) => e.id === id).length, 0); }

  autosize() {
    const { replicas, nodes } = suggest(this.snapshot);
    for (const d of SLOTS) this.slots[d.id] = this.slots[d.id].map((e) => ({ ...e, replicas: nodes[e.uid] ?? replicas[e.uid] ?? e.replicas }));
    this.say(`Sized for ${this.targetRps.toLocaleString('en-US')} RPS at 70% utilisation`);
  }
  go(view: 'library' | 'build' | 'results') { this.view = view; this.toast = ''; }
  browse(slot: LibraryFilter) { this.librarySlot = slot; this.go('library'); }
  say(msg: string) {
    this.toast = msg;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => (this.toast = ''), 2400);
  }
}

export const app = new Store();
export const CATALOG_COUNT = CATALOG.length;
