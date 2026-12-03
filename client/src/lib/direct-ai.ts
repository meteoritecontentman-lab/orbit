/**
 * Solo mode: real DeepSeek calls straight from the browser.
 *
 * Used only when the app is opened without a class server (e.g. the GitHub
 * Pages build) and the teacher has pasted their own key. The key lives in this
 * browser's localStorage and is sent only to api.deepseek.com — it is never in
 * the bundle, the repo, or any page source.
 *
 * Single device only: there is no shared server, so every phone has its own
 * room. For a whole class, connect the API server instead.
 */
import SYSTEM_PROMPT from '../../../content/system-prompt.txt?raw';
import { getActiveKey } from './default-key';
import type { PostType } from './types';

const BASE = 'https://api.deepseek.com';
const MODEL = 'deepseek-flash';

export interface ReactionInput {
  kind: 'comment' | 'post' | 'dm';
  author: string;
  text: string;
  energy: number;
  post?: { author: string; text: string } | null;
  parent?: { author: string; text: string } | null;
  recent?: string[];
  to?: string;
  history?: { from: string; text: string }[];
  note?: string;
  /** >0 fair point, <0 piling on. */
  signal?: number;
  /** How many times they've made this point already (1 = first). */
  repeat?: number;
}

export interface ReactionResult {
  noah_reply: string | null;
  crowd_replies: { username: string; text: string }[];
  crowd_energy: number;
  reason: string;
  flagged: boolean;
}

export interface FeedPost {
  username: string;
  caption: string;
  likes: number;
  type: PostType;
}

export interface AiProvider {
  label: string;
  lastOk: boolean | null;
  lastError: string | null;
  calls: number;
  react(input: ReactionInput): Promise<ReactionResult>;
  feed(): Promise<FeedPost[]>;
  callout(input: { first: string; handle: string }): Promise<string>;
}

const CROWD = ['@lil_marcus', '@syd.04', '@trey.2x', '@kaylaa.x', '@jaydenhoops', '@dani.mtz'];

const PERSONAS: Record<string, string> = {
  '@noah_vance': `He is petty, dry and deflects. He never fully apologises, but if the student is fair and keeps pushing he can show a flicker of guilt ("damn ok", "i mean its just jokes"). Never corny, never more than 2 short lines.`,
  '@john_webber': `He's a normal kid who posts videos and streams - not a victim caricature, not corny. If the student is kind or checks on him, he softens: short, a little surprised, genuinely appreciates it, and may admit it stings. If they joke, he jokes back. If they're fake or mean, he goes dry and guarded. Never trauma-dump, never write a speech.`,
};

const UNSAFE =
  /\b(suicid\w*|self[- ]?harm|kill\w*|murder\w*|rape\w*|porn\w*|nudes?|naked|sex\w*|fag\w*|retard\w*|nigg\w*|slut\w*|whore\w*|meth|heroin|cocaine|gun|shoot|stab\w*)\b/i;

const FLAG =
  /\b(f+u+c+k+|s+h+i+t+|b+i+t+c+h|ass+hole|dumb+ass|r+e+t+a+r+d|f+a+g+|slut|whore|kys|kill your ?self|shut up|loser|ugly|dumb|idiot|nobody likes you|weirdo|freak)\b/i;

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

const REPEAT_MOCK =
  /(defending again|said it again|say it again|repeat(ed|ing)?|copy ?pasted|broken record|we heard (u|you)|heard (u|you) the first time|said it twice|still typing essays|new fan)/i;

function extractJson(raw: string | null): any {
  if (!raw) return null;
  const text = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    return JSON.parse(text);
  } catch {
    /* brace scan below */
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

function normHandle(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let handle = value.trim().toLowerCase().replace(/\s+/g, '_');
  if (!handle) return null;
  if (!handle.startsWith('@')) handle = `@${handle}`;
  handle = handle.replace(/[^@a-z0-9._]/g, '');
  return handle.length > 2 ? handle.slice(0, 20) : null;
}

function normText(value: unknown, max = 140): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : null;
}

function contextBlock(input: ReactionInput): string {
  const lines: string[] = [];
  lines.push(
    `Crowd energy right now: ${Math.round(input.energy)}/100 (0 = everyone with Noah, 100 = everyone with John).`,
  );

  if (input.kind === 'comment') {
    lines.push(`Post by ${input.post?.author ?? '@noah_vance'}: "${input.post?.text ?? ''}"`);
    if (input.parent) lines.push(`Replying under ${input.parent.author}: "${input.parent.text}"`);
  }
  if (input.recent?.length) {
    lines.push(`Recent comments in the thread: ${input.recent.slice(-6).join(' | ')}`);
  }
  lines.push(`Existing crowd handles you can use: ${CROWD.join(', ')}.`);
  lines.push('');

  if (input.kind === 'dm') {
    const persona = PERSONAS[input.to ?? ''] ?? 'Casual, brief, a little nosy. One short line.';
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
    lines.push(
      'Write 1-3 crowd replies that react to the student (not to each other). Include "@noah_vance" only if he would reply.',
    );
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
  if ((input.signal ?? 0) > 0) {
    lines.push('- Their point is fair. At least one crowd reply should half-agree, and crowd_energy must go up.');
  } else if ((input.signal ?? 0) < 0) {
    lines.push('- They are just piling on. crowd_energy must go down.');
  }
  if ((input.repeat ?? 1) > 1) {
    lines.push(`- They have made a similar point ${input.repeat} times, so it lands less than the first time — but don't mock them for it.`);
  }
  lines.push('- Write "reason" about the room\'s mood, never about the student\'s writing.');

  lines.push('');
  lines.push('Return the JSON object only.');
  return lines.join('\n');
}

function friendlyError(status: number, body: string): string {
  if (status === 401) return 'DeepSeek rejected the key (401). Check it and paste it again.';
  if (status === 402) return 'DeepSeek says the account has no balance (402).';
  if (status === 429) return 'DeepSeek rate limit reached (429). Wait a moment.';
  return `DeepSeek error ${status}: ${body.slice(0, 120)}`;
}

export function createDirectProvider(apiKey: string): AiProvider {
  const provider: AiProvider = {
    label: `${MODEL} · this device`,
    lastOk: null,
    lastError: null,
    calls: 0,

    async react(input: ReactionInput): Promise<ReactionResult> {
      const content = await providerCall(provider, [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: contextBlock(input) },
      ]);
      const parsed = extractJson(content);
      if (!parsed) throw new Error("DeepSeek didn't return usable JSON. Try that again.");

      const source: any[] = Array.isArray(parsed.crowd_replies) ? parsed.crowd_replies : [];
      const replies = source
        .slice(0, 3)
        .map((r: any) => ({ username: normHandle(r?.username), text: normText(r?.text) }))
        .filter(
          (r: any): r is { username: string; text: string } =>
            Boolean(r.username) && Boolean(r.text) && !UNSAFE.test(r.text),
        );

      const energy = Number(parsed.crowd_energy);
      const repeat = Number(input.repeat) || 1;
      const scrubbed = repeat <= 2 ? replies.filter((r) => !REPEAT_MOCK.test(r.text)) : replies;
      const rawNoah = normText(parsed.noah_reply);
      return {
        noah_reply:
          UNSAFE.test(String(rawNoah ?? '')) || (repeat <= 2 && rawNoah && REPEAT_MOCK.test(rawNoah))
            ? null
            : rawNoah,
        crowd_replies: scrubbed,
        crowd_energy: Number.isFinite(energy) ? clamp(Math.round(energy), 0, 100) : Math.round(input.energy),
        reason: normText(parsed.reason, 120) ?? 'The room reacted.',
        flagged: Boolean(parsed.flagged) || FLAG.test(input.text),
      };
    },

    async feed(): Promise<FeedPost[]> {
      const content = await providerCall(provider, [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content:
            'Generate 3 random homepage posts for the feed now. Nothing about Noah or John. Mix gaming, school, sports, food and random thoughts. JSON only.',
        },
      ]);
      const parsed = extractJson(content);
      const posts = Array.isArray(parsed?.posts) ? parsed.posts : [];
      return posts
        .slice(0, 3)
        .map((p: any) => ({
          username: normHandle(p?.username),
          caption: normText(p?.caption, 110),
          likes: clamp(Number(p?.likes) || 40, 1, 4000),
          type: (['video', 'photo', 'stream'].includes(p?.type) ? p.type : 'photo') as PostType,
        }))
        .filter((p: any) => p.username && p.caption && !UNSAFE.test(p.caption));
    },

    async callout({ first, handle }: { first: string; handle: string }): Promise<string> {
      const content = await providerCall(provider, [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: `Generate ONE post from @noah_vance clowning a classmate who just defended @john_webber in the comments. Their first name is "${first}" and handle is "${handle}". Petty and dry, under 14 words, no slurs, no threats. JSON only:
{"posts":[{"username":"@noah_vance","caption":"...","likes":120,"type":"photo"}]}`,
        },
      ]);
      const caption = normText(extractJson(content)?.posts?.[0]?.caption, 120);
      if (caption && !UNSAFE.test(caption)) return caption;
      return `${first} fighting for his life in the comments rn 😭`;
    },
  };

  return provider;
}

/** One HTTP call with the provider's bookkeeping attached. */
async function providerCall(
  provider: AiProvider,
  messages: { role: string; content: string }[],
): Promise<string> {
  const key = getActiveKey();
  if (!key) throw new Error('No DeepSeek key saved on this device.');

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch(`${BASE}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: MODEL,
        messages,
        temperature: 0.95,
        max_tokens: 700,
        response_format: { type: 'json_object' },
        // Short JSON tasks — skip the hidden reasoning pass.
        thinking: { type: 'disabled' },
      }),
      signal: controller.signal,
    });

    const raw = await res.text();
    if (!res.ok) {
      provider.lastOk = false;
      provider.lastError = friendlyError(res.status, raw);
      throw new Error(provider.lastError);
    }

    const content = JSON.parse(raw)?.choices?.[0]?.message?.content ?? '';
    provider.lastOk = true;
    provider.lastError = null;
    provider.calls += 1;
    if (!content) throw new Error("DeepSeek returned an empty answer. Try again.");
    return content;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      provider.lastOk = false;
      provider.lastError = 'DeepSeek timed out.';
      throw new Error(provider.lastError);
    }
    if (err instanceof TypeError) {
      provider.lastOk = false;
      provider.lastError = "Couldn't reach DeepSeek (network or CORS).";
      throw new Error(provider.lastError);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}
