/**
 * Tiny in-memory store with debounced JSON persistence.
 * Perfect for a classroom demo: survive a server restart without a database.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(here, '../data');
const FILE = path.join(DATA_DIR, 'state.json');

export function createStore(seedFn) {
  const state = load() ?? seedFn();

  /** token -> { username, role, createdAt } — kept in memory only. */
  const sessions = new Map();
  let timer = null;

  function load() {
    try {
      const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      if (!saved || !Array.isArray(saved.posts)) return null;
      return {
        energy: saved.energy,
        energyHistory: saved.energyHistory ?? [],
        people: saved.people ?? {},
        posts: saved.posts ?? [],
        comments: saved.comments ?? [],
        dms: saved.dms ?? [],
        lastReason: saved.lastReason ?? '',
        morale: typeof saved.morale === 'number' ? saved.morale : 34,
        targets: saved.targets ?? {},
        blocked: saved.blocked ?? [],
      };
    } catch {
      return null;
    }
  }

  function persist() {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(FILE, JSON.stringify(state, null, 2));
    } catch (err) {
      console.error('[store] could not persist state:', err.message);
    }
  }

  function save() {
    clearTimeout(timer);
    timer = setTimeout(persist, 400);
  }

  function reset(seedToo = true) {
    const fresh = seedFn();
    state.energy = fresh.energy;
    state.energyHistory = fresh.energyHistory;
    state.people = fresh.people;
    state.posts = fresh.posts;
    state.comments = fresh.comments;
    state.dms = fresh.dms;
    state.lastReason = fresh.lastReason;
    state.morale = fresh.morale;
    state.targets = fresh.targets ?? {};
    state.blocked = fresh.blocked ?? [];
    persist();
  }

  return { state, sessions, save, persist, reset, FILE };
}
