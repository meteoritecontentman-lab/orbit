/**
 * Solo backend — the whole room runs in this browser.
 *
 * Used on static hosting (GitHub Pages) when the teacher pastes their own
 * DeepSeek key. There is NO scripted fallback: every crowd reply, DM, callout
 * and filler post is a real model call. If the call fails, the UI says so.
 *
 * Single device only. For a shared class room, connect the API server.
 */
import seedData from '../../../content/seed.json';
import type { AiProvider, ReactionInput } from './direct-ai';
import type {
  Backend,
  BlockedItem,
  Comment,
  DM,
  Person,
  Post,
  PostType,
  ProfileData,
  Snapshot,
  TargetInfo,
  TeacherData,
} from './types';
import { BlockedError } from './blocked';

const KEY = 'orbit.solo.db';
const TEACHER_PASSWORD = 'orbit2026';

interface SoloDB {
  energy: number;
  energyHistory: { t: number; v: number }[];
  people: Record<string, Person>;
  posts: Post[];
  comments: Comment[];
  dms: DM[];
  session: string | null;
  role: 'student' | 'teacher' | null;
  lastReason: string;
  morale: number;
  targets: Record<string, TargetInfo>;
  blocked: BlockedItem[];
}

const CROWD = ['@lil_marcus', '@syd.04', '@trey.2x', '@kaylaa.x', '@jaydenhoops', '@dani.mtz'];

const WARM =
  /\b(keep (going|posting|it up)|dont stop|don'?t stop|you'?re good|ur good|you got this|proud of|believe in|ignore (them|him|it|noah)|they'?re wrong|haters|appreciate|support|fan|goat|underrated|not alone|here for (u|you)|hope (ur|you'?re) (ok|okay)|hope ur ok|that sucks|sorry (that|this)|feel bad|rude|mean|unfair|deserve better|love ur|like ur (videos|streams|content)|keep posting|awesome|respect|you did nothing wrong|nothing wrong|not your fault|got (ur|your) back|we got you|with you|dont listen|don'?t listen|ur fine|you'?re fine|keep your head up|dw about it|jealous|(ur|your) (videos?|streams?|content|posts?)|actually (good|great|funny|sick|cool)|big fan|fan of (ur|your)|i like (ur|your))\b/i;

const FLAG =
  /\b(f+u+c+k+|s+h+i+t+|b+i+t+c+h|ass+hole|dumb+ass|r+e+t+a+r+d|f+a+g+|slut|whore|kys|kill your ?self|shut up|loser|ugly|dumb|idiot|nobody likes you|weirdo|freak)\b/i;

const SUPPORTIVE =
  /\b(leave (him|her|them|john) alone|not cool|that'?s bullying|be nice|apologi[sz]e|chill|stop|enough|not funny|imagine if|he didn'?t do anything|team john|harsh|too far|not that deep|just (posts|posting|videos|being)|pick on|mean|feel bad|you did nothing wrong|nothing wrong|not your fault|got (ur|your) back|we got you|with you|dont listen|don'?t listen|ignore (noah|them|him)|ur fine|you'?re fine|keep your head up|(ur|your) (videos?|streams?|content|posts?)|actually (good|great|funny|sick|cool)|big fan|fan of (ur|your)|i like (ur|your)|not a crime|isn'?t a crime|wouldn'?t like|wouldnt like|imagine if|on his (head|case)|clown(ing|ed)|just uploading|doing his thing|mind(ing)? (his|their) own|let (him|the guy) (live|be)|everyone (is|'s) on)\b/i;

const ART: Record<string, { emoji: string; from: string; to: string }> = {
  video: { emoji: '🎬', from: '#2b1b45', to: '#0b0a14' },
  photo: { emoji: '📸', from: '#2a2130', to: '#0d0a10' },
  stream: { emoji: '🎮', from: '#0e2c33', to: '#07100f' },
};

const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function buildFromSeed(): SoloDB {
  const now = Date.now();
  const min = 60_000;
  const raw = seedData as any;

  const people: Record<string, Person> = {};
  for (const p of raw.people) people[p.username] = { ...p, joinedAt: now - min * 60 * 24 * 30 };

  const posts: Post[] = raw.posts.map((p: any) => ({
    id: uid(),
    author: p.author,
    text: p.text,
    type: p.type,
    likes: p.likes ?? 0,
    likedBy: [],
    createdAt: now - min * p.minutesAgo,
    art: p.art,
  }));

  const ids: string[] = [];
  const comments: Comment[] = raw.comments.map((c: any, index: number) => {
    const id = uid();
    ids[index] = id;
    return {
      id,
      postId: posts[c.post].id,
      parentId: typeof c.replyTo === 'number' ? ids[c.replyTo] : null,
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
    session: null,
    role: null,
    lastReason: 'The room is still laughing with Noah.',
    morale: 34,
    targets: {},
    blocked: [],
  };
}

export class SoloBackend implements Backend {
  mode = 'local' as const;
  private db: SoloDB;
  private listeners = new Set<() => void>();

  constructor(private ai: AiProvider) {
    this.db = this.load();
  }

  private load(): SoloDB {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.posts)) {
          parsed.targets ??= {};
          parsed.blocked ??= [];
          if (typeof parsed.morale !== 'number') parsed.morale = 34;
          return parsed;
        }
      }
    } catch {
      /* fall through */
    }
    return buildFromSeed();
  }

  private save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.db));
    } catch {
      /* ignore quota errors */
    }
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  private addComment(input: {
    postId: string;
    parentId: string | null;
    author: string;
    text: string;
    ai?: boolean;
  }) {
    const comment: Comment = {
      id: uid(),
      createdAt: Date.now(),
      flagged: false,
      ai: input.ai ?? false,
      ...input,
    };
    this.db.comments.push(comment);
    return comment;
  }

  private bump(delta: number, reason: string) {
    this.db.energy = clamp(Math.round(this.db.energy + delta), 0, 100);
    this.db.energyHistory.push({ t: Date.now(), v: this.db.energy });
    if (this.db.energyHistory.length > 120) this.db.energyHistory.shift();
    this.db.lastReason = reason;
  }

  private wordsOf(text: string) {
    return new Set(
      String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3),
    );
  }

  /** How many times has this student already made this same point? */
  private similarCount(handle: string, text: string) {
    const target = this.wordsOf(text);
    if (target.size < 3) return 1;
    const recent = this.db.comments.filter((c) => c.author === handle && !c.ai).slice(-8);
    let count = 0;
    for (const c of recent) {
      const other = this.wordsOf(c.text);
      if ([...target].filter((w) => other.has(w)).length / Math.max(target.size, 1) >= 0.4) count += 1;
    }
    return count + 1;
  }

  /**
   * Fair points always move the meter, but repeated ones land less.
   * Mirrors the server so solo mode plays the same.
   */
  private energyTarget(signal: number, repeat: number, aiTarget: number) {
    if (signal > 0) {
      const gain = repeat <= 1 ? 6 : repeat === 2 ? 5 : repeat === 3 ? 4 : 3;
      return Math.max(aiTarget, this.db.energy + gain);
    }
    if (signal < 0) return Math.min(aiTarget, this.db.energy - 2);
    return aiTarget;
  }

  private ensurePerson(handle: string) {
    if (this.db.people[handle]) return;
    const words = handle.replace(/^@/, '').replace(/[._\d]+/g, ' ').trim().split(/\s+/);
    const cap = (w?: string) => (w ? w[0].toUpperCase() + w.slice(1) : '');
    this.db.people[handle] = {
      username: handle,
      first: cap(words[0]) || 'Student',
      last: cap(words[1]) || '',
      kind: 'cast',
      bio: 'new here',
      joinedAt: Date.now(),
    };
  }

  private recordBlocked(input: Omit<BlockedItem, 'id' | 'at'>) {
    this.db.blocked.unshift({ ...input, id: uid(), at: Date.now() });
    if (this.db.blocked.length > 200) this.db.blocked.length = 200;
    this.save();
    this.notify();
  }

  private dmTargetsFor(username: string | null): string[] {
    if (!username) return [];
    const active = new Set([...this.db.posts.map((p) => p.author), ...this.db.comments.map((c) => c.author)]);
    return Object.values(this.db.people)
      .filter((p) => p.username !== username && p.kind !== 'teacher' && (p.kind === 'cast' || active.has(p.username)))
      .map((p) => p.username);
  }

  private softenTarget(handle: string) {
    const target = this.db.targets[handle];
    if (!target) return;
    target.heat = Math.max(0, target.heat - 1);
    target.defenders = (target.defenders ?? 0) + 1;
    if (target.heat === 0) {
      const person = this.db.people[handle];
      delete this.db.targets[handle];
      this.bump(5, `${person?.first ?? 'They'} isn't standing alone anymore.`);
    }
    this.save();
    this.notify();
  }

  private async maybeTurnOn(handle: string, text: string) {
    if (!SUPPORTIVE.test(text)) return;
    if (this.db.energy >= 50) return;
    if (Object.keys(this.db.targets).length > 0) return;
    const priorFair = this.db.comments.filter(
      (c) => c.author === handle && !c.ai && SUPPORTIVE.test(c.text),
    ).length;
    if (priorFair < 2) return;
    if (Math.random() > 0.5) return;

    const person = this.db.people[handle];
    if (!person || person.kind !== 'student') return;

    try {
      const caption = await this.ai.callout({ first: person.first, handle });
      const post: Post = {
        id: uid(),
        author: '@noah_vance',
        text: caption,
        type: 'photo',
        likes: 60 + Math.floor(Math.random() * 160),
        likedBy: [],
        createdAt: Date.now(),
        art: ART.photo,
        ai: true,
      };
      (post as Post & { callout?: string }).callout = handle;
      this.db.posts.unshift(post);
      this.db.targets[handle] = { since: Date.now(), heat: 3, postId: post.id, defenders: 0 };
      this.bump(-2, `Noah turned on ${person.first} for backing John.`);
      this.save();
      this.notify();
    } catch {
      /* the provider records the error; no fake callout */
    }
  }

  /** Shared AI reaction pipeline for comments and posts. */
  private async reactToPost(postId: string, text: string, parentId: string | null, maxDelta: number) {
    const me = this.db.session;
    if (!me) return;
    const post = this.db.posts.find((p) => p.id === postId);
    if (!post) return;

    const parent = parentId ? this.db.comments.find((c) => c.id === parentId) ?? null : null;
    const recent = this.db.comments
      .filter((c) => c.postId === postId)
      .slice(-6)
      .map((c) => `${c.author}: "${c.text}"`);

    const signal = SUPPORTIVE.test(text) ? 2 : FLAG.test(text) ? -2 : 0;
    const repeat = this.similarCount(me, text);

    const input: ReactionInput = {
      kind: parentId ? 'comment' : 'post',
      author: me,
      text,
      energy: this.db.energy,
      post: { author: post.author, text: post.text },
      parent: parent ? { author: parent.author, text: parent.text } : null,
      recent,
      signal,
      repeat,
      note: this.db.targets[me]
        ? `${me} is the crowd's current target — Noah turned on them for defending John.`
        : undefined,
    };

    try {
      const result = await this.ai.react(input);

      if (result.flagged) {
        const mine = this.db.comments.find((c) => c.author === me && c.text === text.slice(0, 300));
        if (mine) this.db.comments = this.db.comments.filter((c) => c.id !== mine.id);
        this.recordBlocked({
          author: me,
          text,
          kind: 'comment',
          context: `comment on ${post.author}'s post`,
          reason: result.reason || 'Flagged by AI moderation.',
          source: 'ai',
        });
        return;
      }

      const delta = clamp(
        this.energyTarget(signal, repeat, result.crowd_energy) - this.db.energy,
        -maxDelta,
        maxDelta,
      );
      this.bump(delta, result.reason);

      if (result.noah_reply) {
        this.ensurePerson('@noah_vance');
        this.addComment({ postId, parentId, author: '@noah_vance', text: result.noah_reply, ai: true });
      }
      result.crowd_replies.forEach((reply, index) => {
        this.ensurePerson(reply.username);
        this.addComment({
          postId,
          parentId: index === 0 ? parentId : null,
          author: reply.username,
          text: reply.text,
          ai: true,
        });
      });

      this.save();
      this.notify();

      if (this.db.targets[me] && signal > 0) this.softenTarget(me);
      if (!parentId) await this.maybeTurnOn(me, text);
    } catch {
      this.notify(); // surfaces provider.lastError in the header/teacher console
    }
  }

  async state(): Promise<Snapshot> {
    const me =
      this.db.role === 'teacher'
        ? this.teacherPerson()
        : this.db.session
          ? this.db.people[this.db.session] ?? null
          : null;

    const threads: Record<string, DM[]> = {};
    if (me && this.db.role !== 'teacher') {
      for (const m of this.db.dms) {
        const other = m.from === me.username ? m.to : m.to === me.username ? m.from : null;
        if (!other) continue;
        (threads[other] ||= []).push(m);
      }
    }

    return {
      energy: this.db.energy,
      energyHistory: this.db.energyHistory.slice(-80),
      me,
      role: this.db.role,
      people: this.db.people,
      posts: [...this.db.posts].sort((a, b) => b.createdAt - a.createdAt),
      comments: this.db.comments,
      dms: threads,
      dmTargets: this.db.role === 'teacher' ? [] : this.dmTargetsFor(me?.username ?? null),
      stats: {
        students: Object.values(this.db.people).filter((p) => p.kind === 'student').length,
        posts: this.db.posts.length,
        comments: this.db.comments.length,
        dms: this.db.dms.length,
        flagged: 0,
        blocked: this.db.blocked.length,
      },
      lastReason: this.db.lastReason,
      morale: this.db.morale,
      targets: this.db.targets,
      server: {
        ai: true,
        model: this.ai.label,
        mode: 'local',
        ok: this.ai.lastOk,
        error: this.ai.lastError,
        calls: this.ai.calls,
      },
    };
  }

  private teacherPerson(): Person {
    return { username: '@teacher', first: 'Teacher', last: '', kind: 'teacher', bio: 'Staff console' };
  }

  async join(first: string, last: string) {
    if (first.trim().length < 2 || last.trim().length < 1) {
      throw new Error('Please enter your real first and last name.');
    }
    const base = `${first}_${last}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    let handle = `@${base}`;
    let n = 2;
    while (this.db.people[handle] || handle === '@noah_vance' || handle === '@john_webber') {
      handle = `@${base}${n}`;
      n += 1;
    }
    const person: Person = { username: handle, first, last, kind: 'student', bio: '', joinedAt: Date.now() };
    this.db.people[handle] = person;
    this.db.session = handle;
    this.db.role = 'student';
    this.save();
    this.notify();
    return { token: handle, person };
  }

  async teacherLogin(password: string) {
    if (password !== TEACHER_PASSWORD) throw new Error('Wrong password.');
    this.db.role = 'teacher';
    this.db.session = null;
    this.save();
    this.notify();
    return { token: 'teacher', person: this.teacherPerson() };
  }

  async logout() {
    this.db.session = null;
    this.db.role = null;
    this.save();
    this.notify();
  }

  async like(postId: string) {
    const me = this.db.session;
    const post = this.db.posts.find((p) => p.id === postId);
    if (!post || !me) return;
    const i = post.likedBy.indexOf(me);
    if (i >= 0) {
      post.likedBy.splice(i, 1);
      post.likes = Math.max(0, post.likes - 1);
    } else {
      post.likedBy.push(me);
      post.likes += 1;
    }
    this.save();
    this.notify();
  }

  async comment(postId: string, text: string, parentId?: string | null) {
    const me = this.db.session;
    if (!me) return;
    const post = this.db.posts.find((p) => p.id === postId);
    if (!post) return;

    if (FLAG.test(text)) {
      this.recordBlocked({
        author: me,
        text,
        kind: 'comment',
        context: `comment on ${post.author}'s post`,
        reason: 'Blocked by class rules: language or insults that cross the line.',
        source: 'rules',
      });
      throw new BlockedError('That message was blocked. It crosses the line for this class.');
    }

    const callout = (post as Post & { callout?: string }).callout;
    if (callout && callout !== me && SUPPORTIVE.test(text)) this.softenTarget(callout);

    const parent = parentId ? this.db.comments.find((c) => c.id === parentId) ?? null : null;
    const comment = this.addComment({
      postId,
      parentId: parent?.id ?? null,
      author: me,
      text: text.slice(0, 300),
    });
    this.save();
    this.notify();
    void this.reactToPost(postId, text, comment.id, 6);
  }

  async createPost(text: string, type: PostType) {
    const me = this.db.session;
    if (!me) return;

    if (FLAG.test(text)) {
      this.recordBlocked({
        author: me,
        text,
        kind: 'post',
        context: 'tried to post',
        reason: 'Blocked by class rules: language or insults that cross the line.',
        source: 'rules',
      });
      throw new BlockedError('That message was blocked. It crosses the line for this class.');
    }

    const post: Post = {
      id: uid(),
      author: me,
      text: text.slice(0, 280),
      type,
      likes: Math.floor(Math.random() * 12) + 1,
      likedBy: [],
      createdAt: Date.now(),
      art: ART[type] ?? ART.photo,
    };
    this.db.posts.unshift(post);
    this.save();
    this.notify();
    void this.reactToPost(post.id, text, null, 4);
  }

  async sendDM(to: string, text: string) {
    const me = this.db.session;
    if (!me) return;

    if (FLAG.test(text)) {
      this.recordBlocked({
        author: me,
        text,
        kind: 'dm',
        context: `dm to ${to}`,
        reason: 'Blocked by class rules: language or insults that cross the line.',
        source: 'rules',
      });
      throw new BlockedError('That message was blocked. It crosses the line for this class.');
    }

    this.db.dms.push({ id: uid(), from: me, to, text: text.slice(0, 400), createdAt: Date.now(), ai: false });
    this.save();
    this.notify();

    const history = this.db.dms
      .filter((m) => (m.from === me && m.to === to) || (m.from === to && m.to === me))
      .slice(-9, -1)
      .map((m) => ({ from: m.from, text: m.text }));

    try {
      const result = await this.ai.react({
        kind: 'dm',
        author: me,
        to,
        text,
        energy: this.db.energy,
        history,
      });

      if (result.flagged) {
        this.db.dms = this.db.dms.filter((m) => !(m.from === me && m.ai === false && m.text === text.slice(0, 400)));
        this.recordBlocked({
          author: me,
          text,
          kind: 'dm',
          context: `dm to ${to}`,
          reason: result.reason || 'Flagged by AI moderation.',
          source: 'ai',
        });
        return;
      }

      const delta = clamp(result.crowd_energy - this.db.energy, -3, 3);
      if (delta !== 0) this.bump(delta, result.reason);

      const reply = result.noah_reply || result.crowd_replies[0]?.text || 'hmm';
      this.ensurePerson(to);
      this.db.dms.push({ id: uid(), from: to, to: me, text: reply, createdAt: Date.now(), ai: true });

      if (to === '@john_webber') {
        const shift = WARM.test(text) ? 5 : result.flagged ? -4 : delta < 0 ? -2 : 0;
        if (shift) this.db.morale = clamp(this.db.morale + shift, 0, 100);
      }
      if (this.db.targets[to] && (WARM.test(text) || SUPPORTIVE.test(text))) this.softenTarget(to);

      this.save();
      this.notify();
    } catch {
      this.notify();
    }
  }

  async refreshFeed() {
    try {
      const posts = await this.ai.feed();
      posts.forEach((p, index) => {
        this.ensurePerson(p.username);
        this.db.posts.unshift({
          id: uid(),
          author: p.username,
          text: p.caption,
          type: p.type,
          likes: p.likes,
          likedBy: [],
          createdAt: Date.now() - (145 + index * 47 + Math.floor(Math.random() * 95)) * 60_000,
          art: ART[p.type] ?? ART.photo,
          ai: true,
        });
      });
      this.save();
      this.notify();
    } catch {
      this.notify();
    }
  }

  async profile(username: string): Promise<ProfileData> {
    const person = this.db.people[username];
    if (!person) throw new Error('Not found.');
    return {
      person,
      posts: this.db.posts.filter((p) => p.author === username),
      comments: this.db.comments.filter((c) => c.author === username),
      canDM: this.dmTargetsFor(this.db.session).includes(username),
    };
  }

  subscribe(onChange: () => void): () => void {
    this.listeners.add(onChange);
    return () => {
      this.listeners.delete(onChange);
    };
  }

  async teacherOverview(): Promise<TeacherData> {
    const comments: Record<string, number> = {};
    for (const c of this.db.comments) comments[c.author] = (comments[c.author] || 0) + 1;
    const dms: Record<string, number> = {};
    for (const m of this.db.dms) {
      dms[m.from] = (dms[m.from] || 0) + 1;
      dms[m.to] = (dms[m.to] || 0) + 1;
    }
    return {
      energy: this.db.energy,
      energyHistory: this.db.energyHistory.slice(-80),
      lastReason: this.db.lastReason,
      morale: this.db.morale,
      ai: {
        enabled: true,
        model: this.ai.label,
        ok: this.ai.lastOk,
        error: this.ai.lastError,
        calls: this.ai.calls,
        fallbacks: 0,
      },
      students: Object.values(this.db.people)
        .filter((p) => p.kind === 'student')
        .sort((a, b) => (b.joinedAt || 0) - (a.joinedAt || 0))
        .map((p) => ({ ...p, comments: comments[p.username] || 0, dms: dms[p.username] || 0 })),
      cast: Object.values(this.db.people).filter((p) => p.kind === 'cast'),
      posts: this.db.posts,
      comments: this.db.comments,
      dms: this.db.dms,
      flags: [],
      blocked: this.db.blocked,
      targets: Object.entries(this.db.targets).map(([handle, target]) => ({
        handle,
        name: this.db.people[handle]
          ? `${this.db.people[handle].first} ${this.db.people[handle].last}`.trim()
          : handle,
        ...target,
      })),
      stats: {
        students: Object.values(this.db.people).filter((p) => p.kind === 'student').length,
        posts: this.db.posts.length,
        comments: this.db.comments.length,
        dms: this.db.dms.length,
        flagged: 0,
        blocked: this.db.blocked.length,
      },
    };
  }

  async setEnergy(value: number) {
    this.bump(value - this.db.energy, 'The teacher adjusted the room.');
    this.save();
    this.notify();
  }

  async reset(scope: 'activity' | 'all') {
    if (scope === 'all') {
      const fresh = buildFromSeed();
      fresh.session = this.db.session;
      fresh.role = this.db.role;
      this.db = fresh;
    } else {
      this.db.comments = this.db.comments.filter((c) => !c.ai);
      this.db.dms = [];
      this.db.targets = {};
      this.db.blocked = [];
      this.bump(22 - this.db.energy, 'Session reset.');
    }
    this.save();
    this.notify();
  }

  async clearFlag(id: string, kind: 'comment' | 'dm') {
    if (kind === 'comment') {
      const c = this.db.comments.find((x) => x.id === id);
      if (c) c.flagged = false;
    } else {
      const d = this.db.dms.find((x) => x.id === id);
      if (d) d.flagged = false;
    }
    this.save();
    this.notify();
  }

  async deleteEntry(kind: 'comment' | 'dm' | 'post' | 'blocked', id: string) {
    if (kind === 'comment') {
      const ids = new Set([id]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const c of this.db.comments) {
          if (c.parentId && ids.has(c.parentId) && !ids.has(c.id)) {
            ids.add(c.id);
            grew = true;
          }
        }
      }
      this.db.comments = this.db.comments.filter((c) => !ids.has(c.id));
    } else if (kind === 'dm') {
      this.db.dms = this.db.dms.filter((m) => m.id !== id);
    } else if (kind === 'post') {
      this.db.posts = this.db.posts.filter((p) => p.id !== id);
      this.db.comments = this.db.comments.filter((c) => c.postId !== id);
    } else if (kind === 'blocked') {
      this.db.blocked = this.db.blocked.filter((b) => b.id !== id);
    }
    this.save();
    this.notify();
  }
}
