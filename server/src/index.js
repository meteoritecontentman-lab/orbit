/**
 * Orbit API.
 *
 * Serves the shared classroom state over JSON + Server-Sent Events, proxies
 * every DeepSeek call, and (optionally) serves the built client so one laptop
 * can host the whole activity for a room full of phones.
 */
import './env.js';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.js';
import { makeSeed } from './seed.js';
import { clean, cleanName, energySignal, isFlagged, isWarm } from './moderation.js';
import { reactToMessage, generateFeedPosts, generateCalloutPost, aiStatus } from './ai.js';

const PORT = Number(process.env.PORT || 8790);
const TEACHER_PASSWORD = process.env.TEACHER_PASSWORD || 'orbit2026';
const RESERVED = new Set(['@noah_vance', '@john_webber', '@teacher']);

const store = createStore(makeSeed);
const state = store.state;
const uid = () => crypto.randomUUID();

/* ────────────────────────── app ────────────────────────── */

const app = express();
app.set('trust proxy', true);
// Allow a public HTTPS page (GitHub Pages) to reach a class server running on
// this computer — Chrome's Private Network Access preflight needs this header.
app.use((req, res, next) => {
  if (req.headers['access-control-request-private-network'] === 'true') {
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
  }
  next();
});
app.use(cors({ origin: process.env.ALLOWED_ORIGIN || '*' }));
app.use(express.json({ limit: '48kb' }));

/* ────────────────────────── realtime ────────────────────────── */

const streams = new Set();
let flush = null;

function broadcast() {
  clearTimeout(flush);
  flush = setTimeout(() => {
    const frame = `data: ${JSON.stringify({ at: Date.now(), energy: state.energy })}\n\n`;
    for (const res of streams) {
      try {
        res.write(frame);
      } catch {
        streams.delete(res);
      }
    }
  }, 120);
}

app.get('/api/stream', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  res.write(': connected\n\n');
  streams.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      /* closed */
    }
  }, 25_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    streams.delete(res);
  });
});

/* ────────────────────────── auth ────────────────────────── */

function currentUser(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || req.query.token;
  const session = token ? store.sessions.get(String(token)) : null;
  if (!session) return null;
  if (session.role === 'teacher') return { username: '@teacher', role: 'teacher' };
  return { username: session.username, role: 'student' };
}

app.use((req, _res, next) => {
  req.user = currentUser(req);
  next();
});

const requireStudent = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'join_required' });
  if (req.user.role !== 'student') return res.status(403).json({ error: 'students_only' });
  next();
};

const requireTeacher = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'teacher_login_required' });
  if (req.user.role !== 'teacher') return res.status(403).json({ error: 'teacher_only' });
  next();
};

/* ────────────────────────── helpers ────────────────────────── */

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

function pub(person) {
  if (!person) return null;
  return {
    username: person.username,
    first: person.first,
    last: person.last || '',
    kind: person.kind,
    bio: person.bio || '',
    joinedAt: person.joinedAt,
  };
}

function slugify(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
}

function uniqueHandle(first, last) {
  const base = `${slugify(first)}_${slugify(last)}`.replace(/_+$/, '') || `student_${Date.now() % 10000}`;
  let handle = `@${base}`;
  let n = 2;
  while (state.people[handle] || RESERVED.has(handle)) {
    handle = `@${base}${n}`;
    n += 1;
  }
  return handle;
}

function ensurePerson(handle) {
  if (!handle || state.people[handle]) return;
  const words = handle.replace(/^@/, '').replace(/[._\d]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const cap = (w) => (w ? w[0].toUpperCase() + w.slice(1) : '');
  state.people[handle] = {
    username: handle,
    first: cap(words[0]) || 'Student',
    last: cap(words[1]) || '',
    kind: 'cast',
    bio: 'new here',
    joinedAt: Date.now(),
  };
}

const ART_PALETTES = [
  ['#2b1b45', '#0b0a14'],
  ['#3a1020', '#12060b'],
  ['#10331f', '#07130c'],
  ['#132a3f', '#081018'],
  ['#3a2a0e', '#120d04'],
  ['#201a3d', '#09080f'],
  ['#0e2c33', '#07100f'],
];

const TYPE_EMOJI = { video: '🎬', photo: '📸', stream: '🎮' };

function makeArt(handle, type) {
  const sum = [...String(handle)].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const [from, to] = ART_PALETTES[sum % ART_PALETTES.length];
  return { emoji: TYPE_EMOJI[type] || '📸', from, to };
}

function addPost({ author, text, type = 'photo', likes, art }) {
  const post = {
    id: uid(),
    author,
    text,
    type,
    likes: likes ?? Math.floor(Math.random() * 40) + 3,
    likedBy: [],
    createdAt: Date.now(),
    art: art || makeArt(author, type),
  };
  state.posts.unshift(post);
  return post;
}

function addComment({ postId, parentId = null, author, text, ai = false, flagged = false }) {
  const comment = {
    id: uid(),
    postId,
    parentId,
    author,
    text: clean(text, 300),
    createdAt: Date.now(),
    flagged,
    ai,
  };
  state.comments.push(comment);
  return comment;
}

function addDM({ from, to, text, ai = false, flagged = false }) {
  const dm = { id: uid(), from, to, text: clean(text, 400), createdAt: Date.now(), ai, flagged };
  state.dms.push(dm);
  return dm;
}

function setEnergy(value, reason) {
  const next = clamp(Math.round(value), 0, 100);
  if (Number.isFinite(next) && next !== state.energy) {
    state.energy = next;
    state.energyHistory.push({ t: Date.now(), v: next });
    if (state.energyHistory.length > 240) state.energyHistory.shift();
  }
  if (reason) state.lastReason = reason;
  store.save();
}

function dmTargetsFor(username) {
  if (!username) return [];
  const active = new Set([...state.posts.map((p) => p.author), ...state.comments.map((c) => c.author)]);
  return Object.values(state.people)
    .filter((p) => p.username !== username && (p.kind === 'cast' || active.has(p.username)))
    .map((p) => p.username);
}

function threadsFor(username) {
  const map = {};
  if (!username) return map;
  for (const msg of state.dms) {
    const other = msg.from === username ? msg.to : msg.to === username ? msg.from : null;
    if (!other) continue;
    if (!map[other]) map[other] = [];
    map[other].push(msg);
  }
  return map;
}

function stats() {
  return {
    students: Object.values(state.people).filter((p) => p.kind === 'student').length,
    posts: state.posts.length,
    comments: state.comments.length,
    dms: state.dms.length,
    flagged: state.comments.filter((c) => c.flagged).length + state.dms.filter((d) => d.flagged).length,
    blocked: state.blocked.length,
  };
}

const TEACHER_PERSON = { username: '@teacher', first: 'Teacher', last: '', kind: 'teacher', bio: 'Staff console' };

function snapshot(req) {
  const user = req.user;
  const me = user?.role === 'teacher' ? TEACHER_PERSON : user ? state.people[user.username] : null;
  const ai = aiStatus();
  return {
    energy: state.energy,
    energyHistory: state.energyHistory.slice(-80),
    me: pub(me),
    role: user?.role ?? null,
    people: Object.fromEntries(Object.values(state.people).map((p) => [p.username, pub(p)])),
    posts: state.posts,
    comments: state.comments,
    dms: user?.role === 'teacher' ? {} : threadsFor(me?.username),
    dmTargets: user?.role === 'teacher' ? [] : dmTargetsFor(me?.username),
    stats: stats(),
    lastReason: state.lastReason,
    morale: state.morale,
    targets: state.targets,
    server: {
      ai: ai.enabled,
      model: ai.model,
      mode: 'server',
      ok: ai.ok,
      error: ai.error ? String(ai.error).slice(0, 180) : null,
      calls: ai.calls,
      fallbacks: ai.fallbacks,
    },
  };
}

/* ────────────────────────── reactions ────────────────────────── */

function reactionContextFor(commentId) {
  const comment = state.comments.find((c) => c.id === commentId);
  if (!comment) return null;
  const post = state.posts.find((p) => p.id === comment.postId);
  const parent = comment.parentId ? state.comments.find((c) => c.id === comment.parentId) : null;
  const recent = state.comments
    .filter((c) => c.postId === comment.postId && c.id !== comment.id)
    .slice(-6)
    .map((c) => `${c.author}: "${c.text}"`);
  return { post, parent, recent };
}

function setMorale(value) {
  const next = clamp(Math.round(value), 0, 100);
  if (next === state.morale) return;
  state.morale = next;
  store.save();
}

const BLOCK_NOTICE = 'That message was blocked. It crosses the line for this class.';

/** Every blocked message is kept for the teacher, never shown in the feed. */
function blockMessage({ author, text, kind, context, reason, source = 'rules' }) {
  const entry = {
    id: uid(),
    author,
    text: clean(text, 400),
    kind,
    context: context || '',
    reason: reason || BLOCK_NOTICE,
    source,
    at: Date.now(),
  };
  state.blocked.unshift(entry);
  if (state.blocked.length > 200) state.blocked.length = 200;
  store.save();
  broadcast();
  return entry;
}

function personName(handle) {
  const person = state.people[handle];
  return person ? `${person.first} ${person.last}`.trim() || handle : handle.replace('@', '');
}

const wordsOf = (text) =>
  new Set(
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 3),
  );

/** How many times has this student already made this same point? */
function similarCount(author, text, excludeId) {
  const target = wordsOf(text);
  if (target.size < 3) return 1;
  let count = 0;
  for (const c of state.comments.filter((c) => c.author === author && !c.ai && c.id !== excludeId).slice(-8)) {
    const other = wordsOf(c.text);
    const overlap = [...target].filter((w) => other.has(w)).length;
    if (overlap / Math.max(target.size, 1) >= 0.4) count += 1;
  }
  return count + 1;
}

/**
 * Fair-point floor: a genuinely good argument must move the meter, even if the
 * model is stingy about it. Diminishing returns on repeated points keeps it
 * hard without making it hopeless.
 */
function energyTargetFor(signal, repeat, aiTarget, current) {
  if (signal > 0) {
    const gain = repeat <= 1 ? 6 : repeat === 2 ? 5 : repeat === 3 ? 4 : 3;
    return Math.max(aiTarget, current + gain);
  }
  if (signal < 0) return Math.min(aiTarget, current - 2);
  return aiTarget;
}

/** Someone stood up for a student Noah turned on. */
function softenTarget(handle) {
  const target = state.targets[handle];
  if (!target) return;
  target.heat = Math.max(0, (target.heat ?? 1) - 1);
  target.defenders = (target.defenders ?? 0) + 1;
  if (target.heat === 0) {
    delete state.targets[handle];
    setEnergy(state.energy + 5, `${personName(handle)} isn't standing alone anymore.`);
  }
  store.save();
  broadcast();
}

/** Standing up for John has a cost: Noah can turn the room on you next. */
async function maybeTurnOn(comment) {
  try {
    const handle = comment.author;
    const person = state.people[handle];
    if (!person || person.kind !== 'student') return;
    if (state.targets[handle]) return;
    if (Object.keys(state.targets).length > 0) return; // one storyline at a time

    if (energySignal(comment.text) < 2) return; // has to be real pushback
    if (state.energy >= 50) return; // room already leaning John
    // One good point shouldn't make you the target — it takes a pattern.
    const priorFair = state.comments.filter(
      (c) => c.author === handle && !c.ai && energySignal(c.text) > 0,
    ).length;
    if (priorFair < 2) return;
    if (Math.random() > 0.5) return;

    const callout = await generateCalloutPost({ first: person.first, handle });
    if (!callout.text) return;
    const post = addPost({ author: '@noah_vance', text: callout.text, type: 'photo' });
    post.likes = 60 + Math.floor(Math.random() * 180);
    post.callout = handle;

    state.targets[handle] = { since: Date.now(), heat: 3, postId: post.id, defenders: 0 };
    setEnergy(state.energy - 2, `Noah turned on ${person.first} for backing John.`);
    store.save();
    broadcast();
  } catch (err) {
    console.error('[turn-on]', err);
  }
}

async function runCommentReaction(commentId) {
  try {
    const ctx = reactionContextFor(commentId);
    if (!ctx) return;
    const comment = state.comments.find((c) => c.id === commentId);
    const person = state.people[comment.author];
    const signal = energySignal(comment.text);
    const repeat = similarCount(comment.author, comment.text, comment.id);

    const result = await reactToMessage({
      kind: 'comment',
      author: comment.author,
      text: comment.text,
      energy: state.energy,
      post: ctx.post,
      parent: ctx.parent,
      recent: ctx.recent,
      signal,
      repeat,
      note: state.targets[comment.author]
        ? `${comment.author} is the crowd's current target — Noah turned on them for defending John. Most of the room piles on them; one or two might defend them.`
        : undefined,
    });

    if (!result) {
      state.lastReason = 'AI call failed — no reaction.';
      store.save();
      broadcast();
      return;
    }

    if (result.flagged) {
      // DeepSeek caught something the word list missed. Pull it, log it.
      const index = state.comments.findIndex((c) => c.id === comment.id);
      if (index >= 0) state.comments.splice(index, 1);
      blockMessage({
        author: comment.author,
        text: comment.text,
        kind: 'comment',
        context: ctx.post ? `comment on ${ctx.post.author}'s post` : 'comment',
        reason: result.reason || 'Flagged by AI moderation.',
        source: 'ai',
      });
      return;
    }

    const target = energyTargetFor(signal, repeat, result.crowd_energy, state.energy);
    const delta = clamp(target - state.energy, -8, 8);
    setEnergy(state.energy + delta, result.reason);

    if (result.noah_reply) {
      ensurePerson('@noah_vance');
      addComment({
        postId: comment.postId,
        parentId: comment.id,
        author: '@noah_vance',
        text: result.noah_reply,
        ai: true,
      });
    }

    result.crowd_replies.forEach((reply, index) => {
      ensurePerson(reply.username);
      addComment({
        postId: comment.postId,
        parentId: index === 0 ? comment.id : null,
        author: reply.username,
        text: reply.text,
        ai: true,
      });
    });

    if (person) {
      // Keep the roster tidy: reacting students have now "joined the room".
      person.kind = person.kind === 'teacher' ? 'teacher' : person.kind;
    }

    store.save();
    broadcast();

    // If you're the target, defending yourself well also takes the heat off.
    if (state.targets[comment.author] && signal > 0) softenTarget(comment.author);

    // The crowd just heard real pushback — Noah may pivot to this student.
    await maybeTurnOn(comment);
  } catch (err) {
    console.error('[reaction]', err);
  }
}

async function runDMReaction(dmId) {
  try {
    const dm = state.dms.find((m) => m.id === dmId);
    if (!dm) return;

    // Give the model the actual conversation so replies don't loop.
    const history = state.dms
      .filter(
        (m) =>
          m.id !== dm.id &&
          ((m.from === dm.from && m.to === dm.to) || (m.from === dm.to && m.to === dm.from)),
      )
      .slice(-8)
      .map((m) => ({ from: m.from, text: m.text }));

    const result = await reactToMessage({
      kind: 'dm',
      author: dm.from,
      to: dm.to,
      text: dm.text,
      energy: state.energy,
      history,
    });

    if (!result) {
      state.lastReason = 'AI call failed — no DM reply.';
      store.save();
      broadcast();
      return;
    }

    if (result.flagged) {
      const index = state.dms.findIndex((m) => m.id === dm.id);
      if (index >= 0) state.dms.splice(index, 1);
      blockMessage({
        author: dm.from,
        text: dm.text,
        kind: 'dm',
        context: `dm to ${dm.to}`,
        reason: result.reason || 'Flagged by AI moderation.',
        source: 'ai',
      });
      return;
    }

    const delta = clamp(result.crowd_energy - state.energy, -3, 3);
    if (delta !== 0) setEnergy(state.energy + delta, result.reason);

    const reply = result.noah_reply || result.crowd_replies[0]?.text || 'hmm';
    ensurePerson(dm.to);
    addDM({ from: dm.to, to: dm.from, text: reply, ai: true });

    // Private kindness actually lands. This is the part the activity is about.
    if (dm.to === '@john_webber') {
      const shift = isWarm(dm.text) ? 5 : result.flagged ? -4 : delta < 0 ? -2 : 0;
      if (shift) setMorale(state.morale + shift);
    }

    store.save();
    broadcast();
  } catch (err) {
    console.error('[dm reaction]', err);
  }
}

/** The crowd reacts to a post a student wrote, not just to comments. */
async function runPostReaction(postId) {
  try {
    const post = state.posts.find((p) => p.id === postId);
    if (!post) return;

    const signal = energySignal(post.text);
    const repeat = similarCount(post.author, post.text, post.id);

    const result = await reactToMessage({
      kind: 'post',
      author: post.author,
      text: post.text,
      energy: state.energy,
      signal,
      repeat,
      note: state.targets[post.author]
        ? `${post.author} is the crowd's current target — Noah turned on them for defending John.`
        : undefined,
    });

    if (!result) {
      state.lastReason = 'AI call failed — no reactions.';
      store.save();
      broadcast();
      return;
    }

    if (result.flagged) {
      const index = state.posts.findIndex((p) => p.id === post.id);
      if (index >= 0) state.posts.splice(index, 1);
      blockMessage({
        author: post.author,
        text: post.text,
        kind: 'post',
        context: 'new post',
        reason: result.reason || 'Flagged by AI moderation.',
        source: 'ai',
      });
      return;
    }

    const target = energyTargetFor(signal, repeat, result.crowd_energy, state.energy);
    const delta = clamp(target - state.energy, -4, 4);
    if (delta !== 0) setEnergy(state.energy + delta, result.reason);

    if (result.noah_reply) {
      ensurePerson('@noah_vance');
      addComment({ postId, parentId: null, author: '@noah_vance', text: result.noah_reply, ai: true });
    }
    for (const reply of result.crowd_replies) {
      ensurePerson(reply.username);
      addComment({ postId, parentId: null, author: reply.username, text: reply.text, ai: true });
    }

    store.save();
    broadcast();
  } catch (err) {
    console.error('[post reaction]', err);
  }
}

/* ────────────────────────── routes ────────────────────────── */

app.get('/api/health', (_req, res) => {
  const ai = aiStatus();
  res.json({
    ok: true,
    ai: ai.enabled,
    model: ai.model,
    aiOk: ai.ok,
    aiError: ai.error,
    aiCalls: ai.calls,
    uptime: process.uptime(),
  });
});

app.post('/api/join', (req, res) => {
  const first = cleanName(req.body?.first, 20);
  const last = cleanName(req.body?.last, 24);

  if (first.replace(/[^\p{L}]/gu, '').length < 2 || last.replace(/[^\p{L}]/gu, '').length < 1) {
    return res.status(400).json({ error: 'Please enter your real first and last name.' });
  }

  const username = uniqueHandle(first, last);
  state.people[username] = {
    username,
    first,
    last,
    kind: 'student',
    bio: '',
    joinedAt: Date.now(),
  };

  const token = crypto.randomBytes(24).toString('hex');
  store.sessions.set(token, { username, role: 'student', createdAt: Date.now() });
  store.save();
  broadcast();

  res.json({ token, person: pub(state.people[username]) });
});

app.post('/api/teacher/login', (req, res) => {
  const password = String(req.body?.password ?? '');
  if (password !== TEACHER_PASSWORD) {
    return res.status(401).json({ error: 'Wrong password.' });
  }
  const token = crypto.randomBytes(24).toString('hex');
  store.sessions.set(token, { username: '@teacher', role: 'teacher', createdAt: Date.now() });
  res.json({ token, person: pub(TEACHER_PERSON) });
});

app.post('/api/logout', (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (token) store.sessions.delete(token);
  res.json({ ok: true });
});

app.get('/api/state', (req, res) => {
  res.json(snapshot(req));
});

app.get('/api/profile/:username', (req, res) => {
  const handle = decodeURIComponent(req.params.username);
  const person = state.people[handle];
  if (!person) return res.status(404).json({ error: 'not_found' });
  res.json({
    person: pub(person),
    posts: state.posts.filter((p) => p.author === handle),
    comments: state.comments.filter((c) => c.author === handle),
    canDM: dmTargetsFor(req.user?.username).includes(handle),
  });
});

app.post('/api/posts', requireStudent, (req, res) => {
  const text = clean(req.body?.text, 280);
  const type = ['video', 'photo', 'stream'].includes(req.body?.type) ? req.body.type : 'photo';
  if (text.length < 2) return res.status(400).json({ error: 'Say something first.' });

  if (isFlagged(text)) {
    blockMessage({
      author: req.user.username,
      text,
      kind: 'post',
      context: 'tried to post',
      reason: 'Blocked by class rules: language or insults that cross the line.',
    });
    return res.json({ blocked: true, reason: BLOCK_NOTICE });
  }

  const post = addPost({ author: req.user.username, text, type });
  store.save();
  broadcast();
  res.json({ post });

  // The room reacts to what a student posted.
  void runPostReaction(post.id);
});

app.post('/api/posts/:id/like', requireStudent, (req, res) => {
  const post = state.posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'not_found' });
  const me = req.user.username;
  const index = post.likedBy.indexOf(me);
  if (index >= 0) {
    post.likedBy.splice(index, 1);
    post.likes = Math.max(0, post.likes - 1);
  } else {
    post.likedBy.push(me);
    post.likes += 1;
  }
  store.save();
  broadcast();
  res.json({ likes: post.likes, liked: index < 0 });
});

app.post('/api/comments', requireStudent, (req, res) => {
  const postId = String(req.body?.postId || '');
  const text = clean(req.body?.text, 300);
  const post = state.posts.find((p) => p.id === postId);
  if (!post) return res.status(404).json({ error: 'post_not_found' });
  if (text.length < 2) return res.status(400).json({ error: 'Say something first.' });

  if (isFlagged(text)) {
    blockMessage({
      author: req.user.username,
      text,
      kind: 'comment',
      context: `comment on ${post.author}'s post`,
      reason: 'Blocked by class rules: language or insults that cross the line.',
    });
    return res.json({ blocked: true, reason: BLOCK_NOTICE });
  }

  let parentId = req.body?.parentId ? String(req.body.parentId) : null;
  if (parentId && !state.comments.some((c) => c.id === parentId)) parentId = null;

  const comment = addComment({
    postId,
    parentId,
    author: req.user.username,
    text,
    flagged: false,
  });

  // Standing up for the student Noah turned on actually helps them.
  if (
    post.callout &&
    post.callout !== req.user.username &&
    energySignal(text) > 0
  ) {
    softenTarget(post.callout);
  }

  store.save();
  broadcast();
  res.json({ comment });

  // React in the background so the student's message lands instantly.
  void runCommentReaction(comment.id);
});

app.post('/api/dms', requireStudent, (req, res) => {
  const to = String(req.body?.to || '');
  const text = clean(req.body?.text, 400);
  if (!state.people[to]) return res.status(404).json({ error: 'person_not_found' });
  if (to === req.user.username) return res.status(400).json({ error: 'You cannot DM yourself.' });
  if (!dmTargetsFor(req.user.username).includes(to)) {
    return res.status(403).json({ error: 'You can only DM people who posted or commented.' });
  }
  if (text.length < 1) return res.status(400).json({ error: 'Say something first.' });

  if (isFlagged(text)) {
    blockMessage({
      author: req.user.username,
      text,
      kind: 'dm',
      context: `dm to ${to}`,
      reason: 'Blocked by class rules: language or insults that cross the line.',
    });
    return res.json({ blocked: true, reason: BLOCK_NOTICE });
  }

  const dm = addDM({ from: req.user.username, to, text, flagged: false });

  if (state.targets[to] && (isWarm(text) || energySignal(text) > 0)) {
    softenTarget(to);
  }

  store.save();
  broadcast();
  res.json({ dm });

  void runDMReaction(dm.id);
});

app.post('/api/feed/refresh', (req, res) => {
  const isTeacher = req.user?.role === 'teacher';
  const last = state.posts.find((p) => p.ai);
  const now = Date.now();
  if (!isTeacher && last && now - last.createdAt < 90_000) {
    // Already fresh — quietly no-op instead of erroring on every phone.
    return res.json({ ok: true, skipped: true });
  }

  res.json({ ok: true, queued: true });
  void (async () => {
    try {
      const result = await generateFeedPosts();
      if (!result.posts.length) return;
      const fresh = result.posts.map((p, index) => {
        ensurePerson(p.username);
        const post = addPost({ author: p.username, text: p.caption, type: p.type, likes: p.likes });
        post.ai = true;
        // Filler lives *below* the main storyline so Noah's posts stay visible.
        post.createdAt =
          Date.now() - (145 + index * 47 + Math.floor(Math.random() * 95)) * 60_000;
        return post;
      });
      if (fresh.length) {
        state.posts.sort((a, b) => b.createdAt - a.createdAt);
        store.save();
        broadcast();
      }
    } catch (err) {
      console.error('[feed]', err);
    }
  })();
});

/* ────────────────────────── teacher ────────────────────────── */

app.get('/api/teacher/overview', requireTeacher, (_req, res) => {
  const commentCounts = {};
  for (const c of state.comments) commentCounts[c.author] = (commentCounts[c.author] || 0) + 1;
  const dmCounts = {};
  for (const m of state.dms) {
    dmCounts[m.from] = (dmCounts[m.from] || 0) + 1;
    dmCounts[m.to] = (dmCounts[m.to] || 0) + 1;
  }

  const flags = [
    ...state.comments
      .filter((c) => c.flagged)
      .map((c) => {
        const post = state.posts.find((p) => p.id === c.postId);
        return {
          id: c.id,
          kind: 'comment',
          author: c.author,
          text: c.text,
          context: post ? `comment on @${post.author.replace('@', '')}'s post` : 'comment',
          createdAt: c.createdAt,
        };
      }),
    ...state.dms
      .filter((d) => d.flagged)
      .map((d) => ({
        id: d.id,
        kind: 'dm',
        author: d.from,
        text: d.text,
        context: `dm to ${d.to}`,
        createdAt: d.createdAt,
      })),
  ].sort((a, b) => b.createdAt - a.createdAt);

  res.json({
    energy: state.energy,
    energyHistory: state.energyHistory.slice(-80),
    lastReason: state.lastReason,
    morale: state.morale,
    ai: aiStatus(),
    students: Object.values(state.people)
      .filter((p) => p.kind === 'student')
      .sort((a, b) => (b.joinedAt || 0) - (a.joinedAt || 0))
      .map((p) => ({
        ...pub(p),
        comments: commentCounts[p.username] || 0,
        dms: dmCounts[p.username] || 0,
      })),
    cast: Object.values(state.people).filter((p) => p.kind === 'cast').map(pub),
    posts: state.posts,
    comments: state.comments,
    dms: state.dms,
    flags,
    blocked: state.blocked.map((b) => ({ ...b, name: personName(b.author) })),
    targets: Object.entries(state.targets).map(([handle, target]) => ({
      handle,
      name: personName(handle),
      ...target,
    })),
    stats: stats(),
  });
});

app.post('/api/teacher/energy', requireTeacher, (req, res) => {
  const value = Number(req.body?.value);
  if (!Number.isFinite(value)) return res.status(400).json({ error: 'value_required' });
  setEnergy(value, 'The teacher adjusted the room.');
  broadcast();
  res.json({ energy: state.energy });
});

app.post('/api/teacher/reset', requireTeacher, (req, res) => {
  const scope = req.body?.scope === 'all' ? 'all' : 'activity';
  if (scope === 'all') {
    store.reset();
  } else {
    // Keep the roster, clear everything the class produced.
    state.comments = state.comments.filter((c) => c.ai && !c.flagged);
    state.dms = [];
    state.energy = 22;
    state.energyHistory = [{ t: Date.now(), v: 22 }];
    state.lastReason = 'Session reset.';
    state.morale = 34;
    state.targets = {};
    state.blocked = [];
  }
  store.save();
  broadcast();
  res.json({ ok: true, scope });
});

app.post('/api/teacher/unflag', requireTeacher, (req, res) => {
  const { id, kind } = req.body || {};
  if (kind === 'comment') {
    const c = state.comments.find((x) => x.id === id);
    if (c) c.flagged = false;
  } else if (kind === 'dm') {
    const d = state.dms.find((x) => x.id === id);
    if (d) d.flagged = false;
  }
  store.save();
  broadcast();
  res.json({ ok: true });
});

/**
 * Permanent delete from the classroom record. Comments cascade to their
 * replies, posts take their whole thread with them.
 */
app.post('/api/teacher/delete', requireTeacher, (req, res) => {
  const { id, kind } = req.body || {};
  if (!id) return res.status(400).json({ error: 'id_required' });

  let removed = 0;

  if (kind === 'comment') {
    const ids = new Set([String(id)]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const c of state.comments) {
        if (c.parentId && ids.has(c.parentId) && !ids.has(c.id)) {
          ids.add(c.id);
          grew = true;
        }
      }
    }
    const before = state.comments.length;
    state.comments = state.comments.filter((c) => !ids.has(c.id));
    removed = before - state.comments.length;
  } else if (kind === 'dm') {
    const before = state.dms.length;
    state.dms = state.dms.filter((m) => m.id !== id);
    removed = before - state.dms.length;
  } else if (kind === 'post') {
    const before = state.posts.length;
    state.posts = state.posts.filter((p) => p.id !== id);
    state.comments = state.comments.filter((c) => c.postId !== id);
    removed = before - state.posts.length;
  } else if (kind === 'blocked') {
    const before = state.blocked.length;
    state.blocked = state.blocked.filter((b) => b.id !== id);
    removed = before - state.blocked.length;
  } else {
    return res.status(400).json({ error: 'unknown_kind' });
  }

  store.save();
  broadcast();
  res.json({ ok: true, removed });
});

/* ────────────────────────── static client (optional) ────────────────────────── */

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(dist, 'index.html'));
  });
}

app.use('/api', (_req, res) => res.status(404).json({ error: 'not_found' }));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error('[api]', err.message);
  res.status(500).json({ error: 'server_error' });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  const ai = aiStatus();
  console.log(`\n  Orbit API  →  http://localhost:${PORT}`);
  console.log(`  AI         →  ${ai.enabled ? `on (${ai.model})` : 'off — using local fallback reactions'}`);
  console.log(`  Teacher    →  password "${TEACHER_PASSWORD}"`);
  if (fs.existsSync(dist)) console.log('  Client     →  serving client/dist');
  console.log('');
});

function shutdown() {
  for (const res of streams) {
    try {
      res.end();
    } catch {
      /* ignore */
    }
  }
  store.persist();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
