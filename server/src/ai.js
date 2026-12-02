/**
 * DeepSeek proxy.
 *
 * The API key lives only here, on the server. Every AI call is normalised and
 * length-capped. There is no scripted fallback: if the model fails, nothing is
 * posted and the failure is surfaced in the app.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isFlagged, isUnsafe } from './moderation.js';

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


const DM_PERSONAS = {
  '@noah_vance': `He is petty, dry and deflects. He never fully apologises, but if the student is fair and keeps pushing he can show a flicker of guilt ("damn ok", "i mean its just jokes"). Never corny, never more than 2 short lines.`,
  '@john_webber': `He's a normal kid who posts videos and streams - not a victim caricature, not corny. If the student is kind or checks on him, he softens: short, a little surprised, genuinely appreciates it, and may admit it stings. If they joke, he jokes back. If they're fake or mean, he goes dry and guarded. Never trauma-dump, never write a speech.`,
};

const CROWD_DM_PERSONA = `Casual, brief, a little nosy. One short line.`;

const here = path.dirname(fileURLToPath(import.meta.url));
export const SYSTEM_PROMPT = fs.readFileSync(
  path.resolve(here, '../../content/system-prompt.txt'),
  'utf8',
).trimEnd();

/**
 * Live diagnostics for the join screen and sidebar.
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

async function request(
  model,
  messages,
  { temperature = 0.9, maxTokens = 420, json = true, timeout = 30_000, thinking = process.env.DEEPSEEK_THINKING !== 'on' } = {},
) {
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
    // deepseek-flash thinks before answering by default. These are short JSON
    // tasks: turning it off is faster, cheaper and avoids truncated answers.
    if (thinking) body.thinking = { type: 'disabled' };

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
    console.warn('[ai] local rate limit hit — no reaction this time');
    return null;
  }

  const models = MODEL === FALLBACK_MODEL ? [MODEL] : [MODEL, FALLBACK_MODEL];
  let lastError = null;

  for (const model of models) {
    let budget = opts.maxTokens ?? 420;
    let out = await request(model, messages, { ...opts, maxTokens: budget });

    // deepseek-flash is a reasoning model: it can spend the whole budget
    // thinking, or truncate the JSON mid-object. Give it room and retry.
    if ((out.finish === 'length' || out.reasoningOnly) && budget < 2000) {
      budget = Math.min(2000, budget * 3);
      out = await request(model, messages, { ...opts, maxTokens: budget });
    }
    // Older deployments reject response_format or the thinking toggle.
    if (out.error && /response_format|json_object/i.test(out.error) && opts.json !== false) {
      out = await request(model, messages, { ...opts, maxTokens: budget, json: false });
    }
    if (out.error && /thinking|reasoning/i.test(out.error)) {
      out = await request(model, messages, { ...opts, maxTokens: budget, thinking: false });
    }
    // A dropped connection shouldn't kill the reaction.
    if (out.error === 'timeout') {
      out = await request(model, messages, { ...opts, maxTokens: budget, timeout: 40_000 });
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

const REPEAT_MOCK =
  /(defending again|said it again|say it again|repeat(ed|ing)?|copy ?pasted|broken record|we heard (u|you)|heard (u|you) the first time|said it twice|still typing essays|new fan)/i;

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
  lines.push('How to react (important):');
  lines.push('- React to what the student actually said, not how they said it. Never mock repetition, short messages, or typos.');
  lines.push('- Never remark that they posted before, that they are "defending again", or that they wrote a lot.');
  lines.push('- If their message is very short or casual, answer casually — do not analyse it.');
  lines.push('- Do not reuse an angle that already appears in the recent comments. Vary who speaks and what they say.');
  if (input.signal > 0) {
    lines.push('- Their point is fair. At least one crowd reply should half-agree, and crowd_energy must go up.');
  } else if (input.signal < 0) {
    lines.push('- They are just piling on. crowd_energy must go down.');
  }
  if (input.repeat > 1) {
    lines.push(`- They have made a similar point ${input.repeat} times, so it lands less than the first time — but don't mock them for it.`);
  }
  lines.push('- Write "reason" about the room\'s mood, never about the student\'s writing.');
  lines.push('');
  lines.push('Return the JSON object only.');
  return lines.join('\n');
}

/** React to a comment, a DM, or a student post. Returns null if the AI failed. */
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
    aiRuntime.lastSource = 'none';
    if (!aiRuntime.lastError) aiRuntime.lastError = 'Model returned unusable JSON';
    return null;
  }
  aiRuntime.lastSource = 'ai';

  const crowd = Array.isArray(parsed.crowd_replies) ? parsed.crowd_replies : [];
  const replies = crowd
    .slice(0, 3)
    .map((r) => ({ username: normHandle(r?.username), text: normText(r?.text) }))
    .filter((r) => r.username && r.text && !isUnsafe(r.text));

  const energy = Number(parsed.crowd_energy);
  const flagged = Boolean(parsed.flagged) || isFlagged(input.text);
  const repeat = Number(input.repeat) || 1;

  // The model likes to riff on "you already said that". It's not funny and it
  // punishes students for participating, so drop those lines on early attempts.
  const scrubbed = repeat <= 2 ? replies.filter((r) => !REPEAT_MOCK.test(r.text)) : replies;
  const rawNoah = normText(parsed.noah_reply);

  // Guardrail: a model that returns nonsense shouldn't break the meter.
  return {
    noah_reply: isUnsafe(rawNoah) || (repeat <= 2 && rawNoah && REPEAT_MOCK.test(rawNoah)) ? null : rawNoah,
    crowd_replies: scrubbed,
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
    aiRuntime.lastSource = 'none';
    return { posts: [], source: 'none' };
  }
  const posts = Array.isArray(parsed?.posts) ? parsed.posts : [];
  const cleanPosts = posts
    .slice(0, 3)
    .map((p) => ({
      username: normHandle(p?.username),
      caption: normText(p?.caption, 110),
      likes: clamp(Number(p?.likes) || Math.floor(Math.random() * 180), 1, 4000),
      type: ['video', 'photo', 'stream'].includes(p?.type) ? p.type : 'photo',
    }))
    .filter((p) => p.username && p.caption && !isUnsafe(p.caption));

  return { posts: cleanPosts, source: cleanPosts.length ? 'ai' : 'none' };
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
    { temperature: 1, maxTokens: 700 },
  );

  const parsed = extractJson(reply);
  const caption = normText(parsed?.posts?.[0]?.caption, 120);
  if (caption && !isUnsafe(caption)) return { text: caption, source: 'ai' };

  aiRuntime.fallbacks += 1;
  return { text: '', source: 'none' };
}
