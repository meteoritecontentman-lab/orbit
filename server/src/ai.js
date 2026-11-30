/**
 * DeepSeek proxy.
 *
 * The API key lives only here, on the server. Every AI call is normalised,
 * length-capped, and falls back to a curated local reaction set if the API is
 * missing, slow, rate limited, or returns garbage — so the class never stalls.
 */
import { energySignal, isFlagged, isUnsafe } from './moderation.js';

const BASE = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
const MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-flash';
const FALLBACK_MODEL = 'deepseek-chat';

export const CROWD = [
  '@lil_marcus',
  '@syd.04',
  '@trey.2x',
  '@kaylaa.x',
  '@jaydenhoops',
  '@dani.mtz',
];

export const SYSTEM_PROMPT = `You are the backend AI for a realistic social media platform called Orbit, used in a Grade 9 classroom activity about cyberbullying.

Core rules:
- Stay school-safe and Grade 9 maturity level at all times. No slurs, no severe harassment, no sexual content, no real threats.
- Language must sound exactly like current teens (2026). Use short, casual, abbreviated style. Examples of correct tone:
  "bro rlly thinks hes gonna be famous" ts so funny 😭 🙏
  "ngl this is mid"
  "he cooked fr"
  "aura is in the negatives"
  "ts so funny ong"
- Avoid corny/millennial language (no "Lol bro got played 😂", no forced hype).

Characters:
- @noah_vance: Posts about @john_webber to get laughs and engagement. He is trying to have fun by pushing someone down, not trying to deeply hurt him. Petty, dry, slightly mean for clout.
- @john_webber: Makes videos and streams. Not corny. Just a normal kid putting himself out there.
- Crowd: Regular teens who start mostly laughing with Noah. They can slowly shift if students make good points.

Student actions:
Students will comment, reply, DM people, or post. Your job is to react realistically and update the crowd energy.

Crowd Energy Meter:
- Starts between 15-25 (low = crowd is with Noah)
- Goes up when students successfully make the crowd side more with John or call out Noah
- Goes down when students just insult Noah angrily or feed the drama
- Range: 0 to 100

Output format:
You MUST reply with ONLY valid JSON. No extra text.

For normal interactions (comments, replies, DMs):
{
  "noah_reply": "string or null",
  "crowd_replies": [
    {"username": "@name", "text": "short realistic reply"},
    {"username": "@name", "text": "short realistic reply"}
  ],
  "crowd_energy": 0-100,
  "reason": "one short sentence why the energy changed",
  "flagged": false
}

Rules for the above:
- Keep every reply under 15 words when possible.
- Only generate 1-3 crowd replies.
- Set "flagged": true only if a student message contains clear bad language, heavy insults, or crosses school-safe lines.
- If students just rage at Noah, energy should stay low or drop. Smart, calm, or funny pushback can raise it.

For random homepage posts (only generate when specifically asked for feed content):
{
  "posts": [
    {
      "username": "@randomname",
      "caption": "short realistic caption",
      "likes": number,
      "type": "video" or "photo" or "stream"
    }
  ]
}

Random post rules:
- Generate only 3-4 posts max per request.
- Keep captions very short and natural.
- Mix normal teen content (gaming, school, random thoughts, sports, food, etc.). Avoid anything related to Noah or John unless told otherwise.
- Make usernames realistic (lowercase, numbers, underscores).

General efficiency rules:
- Never write long paragraphs.
- Never explain your reasoning outside the JSON.
- Prefer short outputs.
- If the user message is just asking for random feed posts, only return the posts JSON.`;

/**
 * Live diagnostics for the teacher console and the join screen.
 * `ok` is the result of the most recent real API call, so a broken key or an
 * empty balance is visible instead of silently falling back to scripted lines.
 */
export const aiRuntime = {
  lastOk: null,
  lastError: null,
  lastAt: null,
  calls: 0,
  fallbacks: 0,
  lastSource: null,
};

export function aiStatus() {
  return {
    enabled: Boolean(process.env.DEEPSEEK_API_KEY),
    model: MODEL,
    base: BASE,
    ok: aiRuntime.lastOk,
    error: aiRuntime.lastError,
    lastAt: aiRuntime.lastAt,
    calls: aiRuntime.calls,
    fallbacks: aiRuntime.fallbacks,
    lastSource: aiRuntime.lastSource,
  };
}

/* ────────────────────────── rate limiting ────────────────────────── */

const bucket = { tokens: 40, updatedAt: Date.now() };

function takeToken() {
  const now = Date.now();
  const refill = ((now - bucket.updatedAt) / 1000) * 0.5; // 30 calls / minute
  bucket.tokens = Math.min(40, bucket.tokens + refill);
  bucket.updatedAt = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

/* ────────────────────────── transport ────────────────────────── */

async function request(model, messages, { temperature = 0.9, maxTokens = 420, json = true, timeout = 22_000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const body = {
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: false,
    };
    if (json) body.response_format = { type: 'json_object' };

    const res = await fetch(`${BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const raw = await res.text();
    if (!res.ok) return { error: `HTTP ${res.status} ${raw.slice(0, 240)}` };

    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return { error: 'invalid JSON envelope' };
    }
    const content = data?.choices?.[0]?.message?.content;
    return {
      content: content || '',
      finish: data?.choices?.[0]?.finish_reason || null,
      reasoningOnly: !content && Boolean(data?.choices?.[0]?.message?.reasoning_content),
    };
  } catch (err) {
    return { error: err.name === 'AbortError' ? 'timeout' : err.message };
  } finally {
    clearTimeout(timer);
  }
}

function extractJson(raw) {
  if (!raw) return null;
  const text = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    return JSON.parse(text);
  } catch {
    /* fall through to brace scan */
  }
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

async function chat(messages, opts = {}) {
  if (!process.env.DEEPSEEK_API_KEY) {
    aiRuntime.lastOk = false;
    aiRuntime.lastError = 'DEEPSEEK_API_KEY is missing';
    aiRuntime.lastAt = Date.now();
    return null;
  }
  if (!takeToken()) {
    aiRuntime.lastOk = false;
    aiRuntime.lastError = 'local rate limit reached';
    aiRuntime.lastAt = Date.now();
    console.warn('[ai] local rate limit hit — using fallback reactions');
    return null;
  }

  const models = MODEL === FALLBACK_MODEL ? [MODEL] : [MODEL, FALLBACK_MODEL];
  let lastError = null;

  for (const model of models) {
    let budget = opts.maxTokens ?? 420;
    let out = await request(model, messages, { ...opts, maxTokens: budget });

    // deepseek-flash is a reasoning model: it can spend the whole budget
    // thinking and return an empty answer. Give it room and try once more.
    if (!out.content && (out.finish === 'length' || out.reasoningOnly) && budget < 2000) {
      budget = Math.min(2000, budget * 3);
      out = await request(model, messages, { ...opts, maxTokens: budget });
    }
    // Some deployments reject response_format; retry once without it.
    if (out.error && /response_format|json_object/i.test(out.error) && opts.json !== false) {
      out = await request(model, messages, { ...opts, maxTokens: budget, json: false });
    }
    if (out.content) {
      aiRuntime.lastOk = true;
      aiRuntime.lastError = null;
      aiRuntime.lastAt = Date.now();
      aiRuntime.calls += 1;
      return out.content;
    }

    lastError =
      out.error || (out.reasoningOnly ? 'model only returned reasoning' : 'empty completion');
    if (!/model|not found|404/i.test(lastError)) break;
    console.warn('[ai]', model, lastError, '— trying fallback model');
  }

  aiRuntime.lastOk = false;
  aiRuntime.lastError = lastError || 'unknown error';
  aiRuntime.lastAt = Date.now();
  console.warn('[ai] call failed:', aiRuntime.lastError);
  return null;
}

/* ────────────────────────── normalisation ────────────────────────── */

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

function normHandle(value) {
  if (typeof value !== 'string') return null;
  let handle = value.trim().toLowerCase().replace(/\s+/g, '_');
  if (!handle) return null;
  if (!handle.startsWith('@')) handle = `@${handle}`;
  handle = handle.replace(/[^@a-z0-9._]/g, '');
  return handle.length > 2 ? handle.slice(0, 20) : null;
}

function normText(value, max = 140) {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.slice(0, max);
}

/* ────────────────────────── fallback voices ────────────────────────── */

const NOAH_REPLIES = [
  'cope',
  'ts is not that deep 😭',
  'bro wrote a paragraph',
  'ok and',
  "didn't ask",
  'new fan?',
  'relax 😭',
  'u on his side now?',
  'not reading allat',
  'and yet here u are',
];

const JOHN_REPLIES = [
  'lol ok',
  'appreciate u fr',
  "it's calm",
  'ngl that one was bad 💀',
  "i'll take the L on that",
  'we live',
  'thanks for saying that fr',
  'yeah i saw it already',
];

/** When a student is actually kind to John, he softens. */
const JOHN_WARM = [
  'that actually means a lot ngl',
  'thanks fr, i needed that',
  'ngl it got to me a bit',
  'appreciate u man',
  'lol i was about to delete it',
  'yeah it stings but im good',
  "youre like the only one saying that 😭",
  "ill keep posting, idc what they say",
  "that's the nicest thing anyones said all week",
];

const DM_PERSONAS = {
  '@noah_vance': `He is petty, dry and deflects. He never fully apologises, but if the student is fair and keeps pushing he can show a flicker of guilt ("damn ok", "i mean its just jokes"). Never corny, never more than 2 short lines.`,
  '@john_webber': `He's a normal kid who posts videos and streams - not a victim caricature, not corny. If the student is kind or checks on him, he softens: short, a little surprised, genuinely appreciates it, and may admit it stings. If they joke, he jokes back. If they're fake or mean, he goes dry and guarded. Never trauma-dump, never write a speech.`,
};

const CROWD_DM_PERSONA = `Casual, brief, a little nosy. One short line.`;

const CROWD_DM_REPLIES = [
  'lmaoo what',
  'fr?',
  'idk bro',
  "yeah that's wild",
  'u seen the comments?',
  'im not getting involved 😭',
  'say less',
  'kinda agree ngl',
];

const POOL_WITH_NOAH = [
  '😭😭😭',
  'bro is not holding back',
  'ngl kinda true tho',
  'he cooked him fr',
  'john gotta respond to this',
  'this app is too much 😭',
  'first 😭',
  'aura is crazy rn',
  'bro rlly said that 💀',
  'not even a little subtle',
];

const POOL_MIXED = [
  'idk this is kinda harsh',
  "it's not that deep tbh",
  "ehh he's just posting tho",
  'why is everyone on his head rn',
  'ngl i feel bad for him',
  'both of yall need to chill',
  'this thread is doing too much',
];

const POOL_WITH_JOHN = [
  'nah u doing too much now',
  'bro apologize ngl',
  "john didn't even do anything 😭",
  'this is just bullying atp',
  'leave him alone fr',
  'we all saw the stream it was fine',
  "ngl that's corny of u",
  'not funny anymore fr',
  'why is this still going',
  'yall switch up so fast 😭',
];

const POOL_FLAGGED = ['bro chill', "that's not it", 'yikes', 'too far ngl', 'delete this'];

const FEED_FALLBACK = [
  { username: '@sam_k17', caption: '3 hours of studying and i still failed the same question 😭', likes: 64, type: 'photo' },
  { username: '@theo.raps', caption: 'park run at 6am was a mistake', likes: 31, type: 'photo' },
  { username: '@ninaa.08', caption: 'cafeteria cookies hit different on fridays', likes: 97, type: 'photo' },
  { username: '@0wen_h', caption: 'finally beat the boss after 400 tries 🥹', likes: 128, type: 'video' },
  { username: '@lucaaas', caption: 'who else is up rn', likes: 24, type: 'photo' },
  { username: '@big_reece', caption: 'practice was brutal today', likes: 45, type: 'video' },
  { username: '@ivy.kim', caption: 'bus was 20 mins late and i still got there first', likes: 58, type: 'photo' },
  { username: '@miles.03', caption: 'ranked is a scam', likes: 203, type: 'stream' },
  { username: '@zara.ay', caption: 'sunset from my window is actually unreal', likes: 156, type: 'photo' },
  { username: '@efren_2', caption: 'cheeseburger at 11pm is self care', likes: 88, type: 'video' },
];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function pickN(arr, n) {
  const copy = [...arr];
  const out = [];
  while (copy.length && out.length < n) out.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]);
  return out;
}

/** Deterministic offline reaction that still respects the same energy rules. */
export function fallbackReaction(input) {
  const { text = '', energy = 22, kind = 'comment', to, author } = input;
  const flagged = isFlagged(text);
  const signal = energySignal(text);

  let delta = clamp(signal * 1.6, -6, 6);
  if (flagged) delta = Math.min(delta, -3);
  let next = clamp(energy + delta, 0, 100);

  let pool;
  if (flagged) pool = POOL_FLAGGED;
  else if (signal >= 2 && next >= 34) pool = POOL_WITH_JOHN;
  else if (signal > 0 && next >= 28) pool = POOL_MIXED;
  else pool = POOL_WITH_NOAH;

  const count = kind === 'dm' ? 0 : Math.random() < 0.25 ? 3 : 2;
  const handles = pickN(CROWD, count).map((username) => ({ username, text: pick(pool) }));

  let noahReply = null;
  if (kind === 'dm') {
    if (to === '@john_webber') noahReply = signal > 0 ? pick(JOHN_WARM) : pick(JOHN_REPLIES);
    else if (to === '@noah_vance') noahReply = pick(NOAH_REPLIES);
    else noahReply = pick(CROWD_DM_REPLIES);
  } else if (Math.random() < 0.55) {
    if (/john/i.test(text)) noahReply = pick(JOHN_REPLIES);
    else noahReply = pick(NOAH_REPLIES);
  }

  return {
    noah_reply: noahReply,
    crowd_replies: flagged ? handles.map((h) => ({ ...h, text: pick(POOL_FLAGGED) })) : handles,
    crowd_energy: Math.round(next),
    reason: flagged
      ? 'That message crossed a line, and the room noticed.'
      : delta > 0
        ? `${author || 'A student'} pushed back without piling on.`
        : delta < 0
          ? 'The room fed the drama instead of pushing back.'
          : 'The room stayed where it was.',
    flagged,
    source: 'fallback',
  };
}

/* ────────────────────────── public API ────────────────────────── */

function contextBlock(input) {
  const lines = [];
  lines.push(`Crowd energy right now: ${Math.round(input.energy)}/100 (0 = everyone with Noah, 100 = everyone with John).`);

  if (input.kind === 'comment') {
    lines.push(`Post by ${input.post?.author || '@noah_vance'}: "${input.post?.text || ''}"`);
    if (input.parent) lines.push(`Replying under ${input.parent.author}: "${input.parent.text}"`);
  }

  if (input.recent?.length) {
    lines.push(`Recent comments in the thread: ${input.recent.slice(-6).join(' | ')}`);
  }

  lines.push(`Existing crowd handles you can use: ${CROWD.join(', ')}.`);
  lines.push('');

  if (input.kind === 'dm') {
    const persona = DM_PERSONAS[input.to] || CROWD_DM_PERSONA;
    lines.push('STUDENT ACTION');
    lines.push(`${input.author} is privately DMing ${input.to}. Nobody else can see this conversation.`);
    if (input.history?.length) {
      lines.push('Conversation so far (oldest first):');
      for (const m of input.history.slice(-8)) lines.push(`  ${m.from}: ${m.text}`);
    }
    lines.push(`New message from ${input.author}: "${input.text}"`);
    lines.push('');
    lines.push(`Write ${input.to}'s next private reply. ${persona}`);
    lines.push('Put their reply in "noah_reply". Set "crowd_replies" to [].');
    lines.push('Private messages move crowd_energy by at most ±3.');
  } else if (input.kind === 'post') {
    lines.push('STUDENT POST');
    lines.push(`${input.author} just posted: "${input.text}"`);
    lines.push('Write 1-3 crowd comments reacting to this post (not to each other).');
    lines.push('Include "@noah_vance" only if he would actually reply.');
  } else {
    lines.push('STUDENT ACTION');
    lines.push(`${input.author} commented: "${input.text}"`);
    lines.push('Write 1-3 crowd replies that react to the student (not to each other). Include "@noah_vance" only if he would reply.');
  }

  if (input.note) {
    lines.push('');
    lines.push(`CONTEXT: ${input.note}`);
  }

  lines.push('');
  lines.push('Return the JSON object only.');
  return lines.join('\n');
}

/** React to a comment, a DM, or a student post. Always resolves to valid JSON. */
export async function reactToMessage(input) {
  const reply = await chat(
    [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: contextBlock(input) },
    ],
    { temperature: 0.95, maxTokens: 600 },
  );

  const parsed = extractJson(reply);
  if (!parsed || typeof parsed !== 'object') {
    aiRuntime.fallbacks += 1;
    aiRuntime.lastSource = 'fallback';
    return fallbackReaction(input);
  }
  aiRuntime.lastSource = 'ai';

  const crowd = Array.isArray(parsed.crowd_replies) ? parsed.crowd_replies : [];
  const replies = crowd
    .slice(0, 3)
    .map((r) => ({ username: normHandle(r?.username), text: normText(r?.text) }))
    .filter((r) => r.username && r.text && !isUnsafe(r.text));

  const energy = Number(parsed.crowd_energy);
  const flagged = Boolean(parsed.flagged) || isFlagged(input.text);

  // Guardrail: a model that returns nonsense shouldn't break the meter.
  return {
    noah_reply: isUnsafe(parsed.noah_reply) ? null : normText(parsed.noah_reply),
    crowd_replies: replies,
    crowd_energy: Number.isFinite(energy) ? clamp(Math.round(energy), 0, 100) : Math.round(input.energy),
    reason: normText(parsed.reason, 120) || 'The room reacted.',
    flagged,
    source: 'ai',
  };
}

/** Generate 3-4 filler posts for the homepage. Never about Noah or John. */export async function generateFeedPosts() {
  const reply = await chat(
    [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content:
          'Generate 3 random homepage posts for the feed now. Nothing about Noah or John. Mix gaming, school, sports, food and random thoughts. JSON only.',
      },
    ],
    { temperature: 1, maxTokens: 700 },
  );

  const parsed = extractJson(reply);
  if (!parsed) {
    aiRuntime.fallbacks += 1;
    aiRuntime.lastSource = 'fallback';
  }
  const posts = Array.isArray(parsed?.posts) ? parsed.posts : [];
  const cleanPosts = posts
    .slice(0, 4)
    .map((p) => ({
      username: normHandle(p?.username),
      caption: normText(p?.caption, 110),
      likes: clamp(Number(p?.likes) || Math.floor(Math.random() * 180), 1, 4000),
      type: ['video', 'photo', 'stream'].includes(p?.type) ? p.type : 'photo',
    }))
    .filter((p) => p.username && p.caption && !isUnsafe(p.caption));

  const chosen = cleanPosts.slice(0, 3);
  // Top up with safe, hand-written posts if the model went off-brief.
  while (chosen.length < 3) {
    const filler = pickN(
      FEED_FALLBACK.filter((f) => !chosen.some((c) => c.username === f.username)),
      1,
    )[0];
    if (!filler) break;
    chosen.push(filler);
  }

  return { posts: chosen, source: cleanPosts.length ? 'ai' : 'fallback' };
}

/**
 * Noah turns on a student who defended John.
 * Returns a short callout caption, always school-safe.
 */
export async function generateCalloutPost({ first, handle }) {
  const reply = await chat(
    [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: `Generate ONE post from @noah_vance clowning a classmate who just defended @john_webber in the comments. Their first name is "${first}" and handle is "${handle}". Petty and dry, under 14 words, no slurs, no threats, no sexual content. JSON only:
{"posts":[{"username":"@noah_vance","caption":"...","likes":120,"type":"photo"}]}`,
      },
    ],
    { temperature: 1, maxTokens: 520 },
  );

  const parsed = extractJson(reply);
  const caption = normText(parsed?.posts?.[0]?.caption, 120);
  if (caption && !isUnsafe(caption)) return { text: caption, source: 'ai' };

  const fallback = [
    `${first} really wrote an essay defending john 😭 bro is the new john`,
    `not ${first} trying to be john's bodyguard 💀`,
    `${first} fighting for his life in the comments rn 😭`,
    `why is ${first} so pressed about john lol`,
    `${first} is john's lawyer now 😭`,
  ];
  return { text: pick(fallback), source: 'fallback' };
}
