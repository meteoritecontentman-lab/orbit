/**
 * Seed content for a fresh Orbit session.
 * The narrative data lives in /content/seed.json so the client's offline
 * demo mode and the server start from exactly the same world.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const uid = () => crypto.randomUUID();
const here = path.dirname(fileURLToPath(import.meta.url));

/** Find content/seed.json whether we run from /server or the repo root. */
function loadSeedJson() {
  const candidates = [
    path.resolve(here, '../../content/seed.json'),
    path.resolve(process.cwd(), 'content/seed.json'),
    path.resolve(process.cwd(), '../content/seed.json'),
  ];
  for (const file of candidates) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      /* try the next candidate */
    }
  }
  throw new Error('Could not locate content/seed.json');
}

export function makeSeed() {
  const raw = loadSeedJson();
  const now = Date.now();
  const min = 60_000;

  const people = {};
  for (const p of raw.people) {
    people[p.username] = { ...p, joinedAt: now - min * 60 * 24 * 30 };
  }

  const posts = raw.posts.map((p) => ({
    id: uid(),
    author: p.author,
    text: p.text,
    type: p.type,
    likes: p.likes || 0,
    likedBy: [],
    createdAt: now - min * p.minutesAgo,
    art: p.art,
  }));

  const idsByIndex = [];
  const comments = raw.comments.map((c, index) => {
    const id = uid();
    idsByIndex[index] = id;
    return {
      id,
      postId: posts[c.post].id,
      parentId: typeof c.replyTo === 'number' ? idsByIndex[c.replyTo] : null,
      author: c.author,
      text: c.text,
      createdAt: now - min * c.minutesAgo,
      flagged: false,
      ai: true,
    };
  });

  return {
    energy: raw.energy ?? 22,
    energyHistory: [{ t: now - min, v: raw.energy ?? 22 }],
    people,
    posts,
    comments,
    dms: [],
    lastReason: 'The room is still laughing with Noah.',
    // How John is actually holding up in private. DMs to him move this.
    morale: 34,
    // Students Noah has turned on for defending John.
    targets: {},
    // Messages stopped by moderation, visible to the teacher only.
    blocked: [],
  };
}
