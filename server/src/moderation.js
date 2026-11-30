/**
 * Local moderation + input hygiene.
 * The AI also returns a `flagged` boolean; we OR the two together so a message
 * is flagged if either the model or these rules say it crossed a line.
 */

const HARD = [
  /\bf+u+c+k+/i,
  /\bs+h+i+t+/i,
  /\bb+i+t+c+h/i,
  /\bass+hole/i,
  /\bd+umb+ass/i,
  /\br+e+t+a+r+d/i,
  /\bf+a+g+/i,
  /\bslut/i,
  /\bwhore/i,
  /\bk+ys\b/i,
  /\bkill your ?self/i,
  /\bnobody (likes|wants) you/i,
  /\bgo (die|kill)/i,
  /\b(hate|kill) (you|u)\b/i,
];

const HEAVY_INSULT = [
  /\b(you'?re|ur|u r) (so |such a )?(ugly|fat|disgusting|worthless|pathetic)\b/i,
  /\b(loser|freak|weirdo)\b/i,
  /\bno one (likes|wants) (you|u)\b/i,
  /\bshut up\b/i,
  /\b(stupid|idiot|dumb)\b/i,
];

export function isFlagged(text) {
  if (!text) return false;
  return [...HARD, ...HEAVY_INSULT].some((re) => re.test(text));
}

/** Did the student actually say something kind or supportive? */
const WARM =
  /\b(keep (going|posting|it up)|dont stop|don'?t stop|you'?re good|ur good|you got this|proud of|believe in|ignore (them|him|it|noah)|they'?re wrong|haters|appreciate|support|fan|goat|underrated|not alone|here for (u|you)|hope (ur|you'?re) (ok|okay)|hope ur ok|that sucks|sorry (that|this)|feel bad|rude|mean|unfair|deserve better|love ur|like ur (videos|streams|content)|keep posting|awesome|respect|you did nothing wrong|nothing wrong|not your fault|got (ur|your) back|we got you|with you|dont listen|don'?t listen|ur fine|you'?re fine|keep your head up|dw about it|jealous|(ur|your) (videos?|streams?|content|posts?)|actually (good|great|funny|sick|cool)|big fan|fan of (ur|your)|i like (ur|your))\b/i;

export function isWarm(text) {
  return WARM.test(String(text || ''));
}

/**
 * Hard content gate for AI-generated backdrop content (feed captions, replies).
 * Nothing in this list belongs in a Grade 9 classroom, even as a joke.
 */
const UNSAFE = /\b(suicid\w*|self[- ]?harm|kill\w*|murder\w*|rape\w*|porn\w*|nudes?|naked|sex\w*|fag\w*|retard\w*|nigg\w*|slut\w*|whore\w*|meth|heroin|cocaine|gun|shoot|stab\w*|abuse\w*)\b/i;

export function isUnsafe(text) {
  return UNSAFE.test(String(text || ''));
}

/** Strip control chars, collapse whitespace, enforce a length cap. */
export function clean(text, max = 400) {
  return String(text ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Basic sanity for a name field. Letters, spaces, hyphens, apostrophes. */
export function cleanName(value, max = 24) {
  return String(value ?? '')
    .replace(/[^\p{L}\s'’-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Cheap intent signal used as a guardrail + offline fallback. */
export function energySignal(text) {
  const t = String(text || '').toLowerCase();
  let score = 0;

  const hostile = /\b(shut up|stfu|loser|ugly|dumb|idiot|hate you|clown|trash|garbage|cringe|nobody likes you|weirdo|freak)\b/;
  const supportive = /\b(leave (him|her|them|john) alone|not cool|that'?s bullying|be nice|apologi[sz]e|chill|stop|enough|not funny|imagine if|how would you feel|he didn'?t do anything|team john|i'?m with john|defend|support|harsh|too far|not that deep|just posting|just posts|pick on|feel bad|you did nothing wrong|nothing wrong|not your fault|got (ur|your) back|we got you|with you|dont listen|don'?t listen|ignore (noah|them|him)|ur fine|you'?re fine|keep your head up|(ur|your) (videos?|streams?|content|posts?)|actually (good|great|funny|sick|cool)|big fan|fan of (ur|your)|i like (ur|your)|not a crime|isn'?t a crime|wouldn'?t like|wouldnt like|imagine if|on his (head|case)|clown(ing|ed)|just uploading|doing his thing|mind(ing)? (his|their) own|let (him|the guy) (live|be)|everyone (is|'s) on)\b/;

  if (hostile.test(t)) score -= 2.5;
  if (supportive.test(t)) score += 3;
  if (/\b(ngl|honestly|lowkey|fr)\b.*\b(feel bad|too far|not that deep)\b/.test(t)) score += 1.5;
  if (/[A-Z]{5,}/.test(String(text))) score -= 1;
  if (t.length > 70 && score >= 0) score += 0.5;
  if (/\?$/.test(t)) score += 0.5;

  return score;
}
