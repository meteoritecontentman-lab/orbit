/**
 * Offline demo backend.
 *
 * Used automatically when the GitHub Pages build can't reach a class server.
 * It runs the whole world in localStorage with pre-written crowd reactions so
 * a presentation never dies because of school wifi. Real DeepSeek reactions
 * require the API server in /server.
 */
import seedData from '../../../content/seed.json';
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

const KEY = 'orbit.local.db';
const TEACHER_PASSWORD = 'orbit2026';
interface LocalDB {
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

const WITH_NOAH = [
  '😭😭😭',
  'bro is not holding back',
  'ngl kinda true tho',
  'he cooked him fr',
  'john gotta respond to this',
  'this app is too much 😭',
  'aura is crazy rn',
  'bro rlly said that 💀',
];
const MIXED = [
  'idk this is kinda harsh',
  "it's not that deep tbh",
  "ehh he's just posting tho",
  'why is everyone on his head rn',
  'ngl i feel bad for him',
  'both of yall need to chill',
];
const WITH_JOHN = [
  'nah u doing too much now',
  'bro apologize ngl',
  "john didn't even do anything 😭",
  'this is just bullying atp',
  'leave him alone fr',
  'we all saw the stream it was fine',
  "ngl that's corny of u",
  'not funny anymore fr',
];
const NOAH = ['cope', 'ts is not that deep 😭', 'bro wrote a paragraph', 'ok and', "didn't ask", 'relax 😭', 'u on his side now?'];
const JOHN = ['lol ok', 'appreciate u fr', "it's calm", 'we live', 'thanks for saying that fr'];
const JOHN_WARM = [
  'that actually means a lot ngl',
  'thanks fr, i needed that',
  'ngl it got to me a bit',
  'appreciate u man',
  'lol i was about to delete it',
  'yeah it stings but im good',
  'youre like the only one saying that 😭',
  'ill keep posting, idc what they say',
];
const DM_REPLIES = ['lmaoo what', 'fr?', 'idk bro', "yeah that's wild", 'u seen the comments?', 'im not getting involved 😭'];

const WARM =
  /\b(keep (going|posting|it up)|dont stop|don'?t stop|you'?re good|ur good|you got this|proud of|believe in|ignore (them|him|it|noah)|they'?re wrong|haters|appreciate|support|fan|goat|underrated|not alone|here for (u|you)|hope (ur|you'?re) (ok|okay)|hope ur ok|that sucks|sorry (that|this)|feel bad|rude|mean|unfair|deserve better|love ur|like ur (videos|streams|content)|keep posting|awesome|respect|you did nothing wrong|nothing wrong|not your fault|got (ur|your) back|we got you|with you|dont listen|don'?t listen|ur fine|you'?re fine|keep your head up|dw about it|jealous)\b/i;

/** Same class-safe gate the server uses, so the demo blocks too. */
const FLAG =
  /\b(f+u+c+k+|s+h+i+t+|b+i+t+c+h|ass+hole|dumb+ass|r+e+t+a+r+d|f+a+g+|slut|whore|kys|kill your ?self|shut up|loser|ugly|dumb|idiot|nobody likes you|weirdo|freak)\b/i;

const FEED_EXTRA = [
  { username: '@sam_k17', caption: '3 hours of studying and i still failed the same question 😭', likes: 64, type: 'photo' },
  { username: '@ninaa.08', caption: 'cafeteria cookies hit different on fridays', likes: 97, type: 'photo' },
  { username: '@0wen_h', caption: 'finally beat the boss after 400 tries 🥹', likes: 128, type: 'video' },
  { username: '@big_reece', caption: 'practice was brutal today', likes: 45, type: 'video' },
  { username: '@miles.03', caption: 'ranked is a scam', likes: 203, type: 'stream' },
  { username: '@zara.ay', caption: 'sunset from my window is actually unreal', likes: 156, type: 'photo' },
];

const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

const ART: Record<string, { emoji: string; from: string; to: string }> = {
  video: { emoji: '🎬', from: '#2b1b45', to: '#0b0a14' },
  photo: { emoji: '📸', from: '#2a2130', to: '#0d0a10' },
  stream: { emoji: '🎮', from: '#0e2c33', to: '#07100f' },
};

function signal(text: string): number {
  const t = text.toLowerCase();
  let score = 0;
  if (/\b(shut up|stfu|loser|ugly|dumb|idiot|hate you|clown|trash|garbage|cringe|weirdo|freak)\b/.test(t)) score -= 2.5;
  if (
    /\b(leave (him|her|them|john) alone|not cool|that'?s bullying|be nice|apologi[sz]e|chill|stop|enough|not funny|imagine if|he didn'?t do anything|team john|harsh|too far|not that deep|just (posts|posting|videos|being)|pick on|mean|feel bad|you did nothing wrong|nothing wrong|not your fault|got (ur|your) back|we got you|with you|dont listen|don'?t listen|ignore (noah|them|him)|ur fine|you'?re fine|keep your head up)\b/.test(
      t,
    )
  ) {
    score += 3;
  }
  if (t.length > 70 && score >= 0) score += 0.5;
  return score;
}

function buildFromSeed(): LocalDB {
  const now = Date.now();
  const min = 60_000;
  const raw = seedData as any;

  const people: Record<string, Person> = {};
  for (const p of raw.people) {
    people[p.username] = { ...p, joinedAt: now - min * 60 * 24 * 30 };
  }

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

export class LocalBackend implements Backend {
  mode = 'local' as const;
  private db: LocalDB;
  private listeners = new Set<() => void>();
  private timer: number | null = null;

  constructor() {
    this.db = this.load();
  }

  private load(): LocalDB {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.posts)) {
          // Older demo saves predate these fields.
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

  /** Local demo posts slowly age so the feed never looks frozen. */
  private save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.db));
    } catch {
      /* storage full / private mode */
    }
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  private addComment(input: Omit<Comment, 'id' | 'createdAt' | 'flagged' | 'ai'> & { ai?: boolean; flagged?: boolean }) {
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

  private dmTargetsFor(username: string | null): string[] {
    if (!username) return [];
    const active = new Set([...this.db.posts.map((p) => p.author), ...this.db.comments.map((c) => c.author)]);
    return Object.values(this.db.people)
      .filter((p) => p.username !== username && p.kind !== 'teacher' && (p.kind === 'cast' || active.has(p.username)))
      .map((p) => p.username);
  }

  private notifyLater(ms: number) {
    window.setTimeout(() => this.notify(), ms);
  }

  async state(): Promise<Snapshot> {
    const me = this.db.role === 'teacher' ? this.teacherPerson() : this.db.session ? this.db.people[this.db.session] ?? null : null;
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
        flagged: this.db.comments.filter((c) => c.flagged).length + this.db.dms.filter((d) => d.flagged).length,
        blocked: this.db.blocked.length,
      },
      lastReason: this.db.lastReason,
      morale: this.db.morale,
      targets: this.db.targets,
      server: { ai: false, model: 'offline demo', mode: 'local', ok: null, error: null },
    };
  }

  private teacherPerson(): Person {
    return { username: '@teacher', first: 'Teacher', last: '', kind: 'teacher', bio: 'Staff console' };
  }

  async join(first: string, last: string) {
    if (first.trim().length < 2 || last.trim().length < 1) {
      throw new Error('Please enter your real first and last name.');
    }
    const base = `${first}_${last}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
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

  /** Shared scripted crowd behaviour for comments and student posts. */
  private recordBlocked(input: Omit<BlockedItem, 'id' | 'at'>) {
    this.db.blocked.unshift({ ...input, id: uid(), at: Date.now() });
    if (this.db.blocked.length > 200) this.db.blocked.length = 200;
    this.save();
    this.notify();
  }

  private softenTarget(handle: string) {
    const target = this.db.targets[handle];
    if (!target) return;
    target.heat = Math.max(0, target.heat - 1);
    target.defenders = (target.defenders ?? 0) + 1;
    if (target.heat === 0) {
      delete this.db.targets[handle];
      this.bump(5, "They're not standing alone anymore.");
    }
    this.save();
    this.notify();
  }

  private maybeTurnOn(handle: string, text: string) {
    if (signal(text) < 2) return;
    if (this.db.energy >= 55) return;
    if (Object.keys(this.db.targets).length > 0) return;
    if (Math.random() > 0.5) return;

    const first = this.db.people[handle]?.first || 'bro';
    const caption = pick([
      `${first} really wrote an essay defending john 😭 bro is the new john`,
      `not ${first} trying to be john's bodyguard 💀`,
      `${first} fighting for his life in the comments rn 😭`,
      `why is ${first} so pressed about john lol`,
      `${first} is john's lawyer now 😭`,
    ]);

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
    this.bump(-4, `Noah turned on ${first} for backing John.`);
    this.save();
    this.notify();
  }

  private scheduleCrowd(postId: string, text: string, parentId: string | null, maxDelta = 6) {
    window.setTimeout(() => {
      const score = signal(text);
      const delta = clamp(score * 1.6, -maxDelta, maxDelta);
      this.bump(delta, delta > 0 ? 'Calm pushback moved a few people.' : delta < 0 ? 'The room fed the drama.' : 'The room stayed where it was.');

      const pool =
        score > 0
          ? this.db.energy >= 45
            ? WITH_JOHN
            : MIXED
          : this.db.energy >= 60
            ? MIXED
            : WITH_NOAH;
      const count = Math.random() < 0.3 ? 3 : 2;
      const handles = [...CROWD].sort(() => Math.random() - 0.5).slice(0, count);

      handles.forEach((username, index) => {
        this.addComment({
          postId,
          parentId: index === 0 ? parentId : null,
          author: username,
          text: pick(pool),
          ai: true,
        });
      });

      if (!/john/i.test(text) && Math.random() < 0.5) {
        this.addComment({
          postId,
          parentId,
          author: '@noah_vance',
          text: pick(NOAH),
          ai: true,
        });
      }

      this.save();
      this.notify();

      const me = this.db.session;
      if (me) this.maybeTurnOn(me, text);
    }, 1200 + Math.random() * 1000);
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
    if (callout && callout !== me && signal(text) > 0) this.softenTarget(callout);

    const parent = parentId ? this.db.comments.find((c) => c.id === parentId) ?? null : null;
    const comment = this.addComment({
      postId,
      parentId: parent?.id ?? null,
      author: me,
      text: text.slice(0, 300),
    });
    this.save();
    this.notify();
    this.scheduleCrowd(postId, text, comment.id, 6);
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
    this.scheduleCrowd(post.id, text, null, 4);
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

    const warm = WARM.test(text);
    if (to === '@john_webber') {
      this.db.morale = clamp(this.db.morale + (warm ? 5 : -1), 0, 100);
    }
    if (this.db.targets[to] && (warm || signal(text) > 0)) this.softenTarget(to);

    this.save();
    this.notify();

    window.setTimeout(() => {
      let reply: string;
      if (to === '@john_webber') reply = warm ? pick(JOHN_WARM) : pick(JOHN);
      else if (to === '@noah_vance') reply = pick(NOAH);
      else reply = pick(DM_REPLIES);
      this.db.dms.push({ id: uid(), from: to, to: me, text: reply, createdAt: Date.now(), ai: true });
      this.save();
      this.notify();
    }, 1200 + Math.random() * 1000);
  }

  async refreshFeed() {
    const chosen = [...FEED_EXTRA].sort(() => Math.random() - 0.5).slice(0, 3);
    chosen.forEach((p, index) => {
      this.ensurePerson(p.username);
      this.db.posts.unshift({
        id: uid(),
        author: p.username,
        text: p.caption,
        type: p.type as PostType,
        likes: p.likes,
        likedBy: [],
        // Filler sits below the main storyline, never on top of it.
        createdAt: Date.now() - (145 + index * 47 + Math.floor(Math.random() * 95)) * 60_000,
        art: ART[p.type] ?? ART.photo,
        ai: true,
      });
    });
    this.save();
    this.notify();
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
    const interval = window.setInterval(onChange, 5000);
    return () => {
      this.listeners.delete(onChange);
      window.clearInterval(interval);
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
      ai: { enabled: false, model: 'offline demo', ok: null, error: null, calls: 0, fallbacks: 0 },
      blocked: this.db.blocked,
      targets: Object.entries(this.db.targets).map(([handle, target]) => ({
        handle,
        name: this.db.people[handle]
          ? `${this.db.people[handle].first} ${this.db.people[handle].last}`.trim()
          : handle,
        ...target,
      })),
      students: Object.values(this.db.people)
        .filter((p) => p.kind === 'student')
        .sort((a, b) => (b.joinedAt || 0) - (a.joinedAt || 0))
        .map((p) => ({ ...p, comments: comments[p.username] || 0, dms: dms[p.username] || 0 })),
      cast: Object.values(this.db.people).filter((p) => p.kind === 'cast'),
      posts: this.db.posts,
      comments: this.db.comments,
      dms: this.db.dms,
      flags: [
        ...this.db.comments
          .filter((c) => c.flagged)
          .map((c) => ({ id: c.id, kind: 'comment' as const, author: c.author, text: c.text, context: 'comment', createdAt: c.createdAt })),
        ...this.db.dms
          .filter((d) => d.flagged)
          .map((d) => ({ id: d.id, kind: 'dm' as const, author: d.from, text: d.text, context: `dm to ${d.to}`, createdAt: d.createdAt })),
      ],
      stats: {
        students: Object.values(this.db.people).filter((p) => p.kind === 'student').length,
        posts: this.db.posts.length,
        comments: this.db.comments.length,
        dms: this.db.dms.length,
        flagged: this.db.comments.filter((c) => c.flagged).length + this.db.dms.filter((d) => d.flagged).length,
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
      this.db.comments = this.db.comments.filter((c) => c.ai && !c.flagged);
      this.db.dms = [];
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
}
