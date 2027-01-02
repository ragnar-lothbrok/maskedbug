// Turns text into text that is safer to share. Every rule here is a pattern, so
// it can miss things: the review step in the widget is the second line of defence.

const RAW_LIMIT = 4000;
const SECRET_WORDS =
  'password|passwd|passphrase|pwd|secret|token|api[-_ ]?key|access[-_ ]?key|private[-_ ]?key|client[-_ ]?key|credential|session[-_ ]?id|csrf|xsrf|cvv|cvc|ssn|jwt';
const SECRET_WHOLE = 'auth|session|sid|pin|otp|pass';
const SECRET_KEY = new RegExp(`(?:${SECRET_WORDS}|authorization|cookie)|(?:^|[^a-z])(?:${SECRET_WHOLE})(?:$|[^a-z])`, 'i');
const VALUE = String.raw`(?:\[\w+\]|"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|[^\s,;&"'}\])]+)`;

// Passwords and codes in plain sentences: "my password is hunter2", "OTP 482913".
const SPOKEN = 'passwords?|passwd|pwd|passcode|otp|pin|(?:verification|security|login|one[- ]time|access|sms) code';

const mixed = (s) => /\d/.test(s) && /[a-z]/i.test(s);

const BUILT_IN = [
  [/-----BEGIN [^-]{0,40}PRIVATE KEY-----[\s\S]*?(?:-----END [^-]{0,40}-----|$)/g, '[key]'],
  [/\bdata:[^\s,"']{0,200},[^\s"')]+/gi, 'data:[hidden]'],
  // user:password@ in a URL
  [/(\b[a-z][a-z0-9+.-]{1,20}:\/\/)[^\s/@"']{1,300}@/gi, '$1[hidden]@'],
  // Header lines: everything after the name goes.
  [/\b((?:proxy-)?authorization|(?:set-)?cookie)(\\*["']?\s*[:=]\s*)[^\r\n]+/gi, '$1$2[hidden]'],
  // Query and fragment values, in full URLs and in relative ones.
  [/([?&#][^\s=&#"'<>]{1,200})=[^\s&#"'<>]*/g, '$1=[hidden]'],
  [/\b(bearer|basic|digest)\s+[\w.~+/=-]{6,}/gi, '$1 [token]'],
  [new RegExp(String.raw`([\w-]{0,40}(?:${SECRET_WORDS})[\w-]{0,40}|\b(?:${SECRET_WHOLE}))(\\*["']?\s*(?:[:=]|%3[ad])\s*\\*)${VALUE}`, 'gi'), '$1$2[hidden]'],
  // Only when the value has a digit, so "password is required" stays readable.
  [new RegExp(String.raw`\b(${SPOKEN})(\s+(?:(?:is|was)\s+)?["']?)(?=[^\s"']{0,60}\d)[^\s"',;]{4,}`, 'gi'), '$1$2[hidden]'],
  [/\beyJ[\w-]{5,}(?:\.[\w-]*){1,4}/g, '[token]'],
  [/\b(?:sk|pk|rk|ghp|gho|ghs|ghu|ghr|glpat|github_pat|xox[a-z]|npm)[-_][\w-]{8,}/g, '[token]'],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{12,}|\bAIza[\w-]{20,}|\bya29\.[\w-]{10,}|\bSG\.[\w-]{10,}\.[\w-]{10,}/g, '[token]'],
  // 40 characters of base64 with slashes, the shape of a cloud secret key.
  [/(?<![\w/+=.-])[A-Za-z0-9/+]{40}(?![\w/+=.-])/g, (m) => (mixed(m) && /[A-Z]/.test(m) && /[a-z]/.test(m) ? '[token]' : m)],
  [/[\p{L}\p{N}._%+'-]{1,128}(?:@|%40)[\p{L}\p{N}.-]{1,253}\.[\p{L}]{2,24}/giu, '[email]'],
  [/(?<![\w:-])(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}(?![\w:-])/gi, '[id]'],
  // IP addresses. Version numbers (v1.2.3.4, Browser/1.2.3.4) and this machine's own address stay.
  [/(?<![\w.]|\w\/)(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\w]|\.\d)/g, (m) => (m === '127.0.0.1' || m === '0.0.0.0' ? m : '[ip]')],
  [/(?<![\w:.])(?:(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,6}(?::[0-9a-f]{1,4}){1,6})(?![\w:])/gi, (m) => (/\d/.test(m) ? '[ip]' : m)],
  [/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi, '[id]'],
  [/(?<![0-9a-z])[0-9a-f]{16,}(?![0-9a-z])/gi, '[id]'],
  [/[A-Za-z0-9]{20,}/g, (m) => (mixed(m) ? '[token]' : m)],
  [/[\w-]{24,}/g, (m) => ((m.match(/\d/g) || []).length > 2 && /[A-Z]/.test(m) && /[a-z]/.test(m) ? '[token]' : m)],
  // Cards, phone numbers, account numbers, IP addresses with many digits. Dates stay.
  [/\+?\(?\d(?:[ .()-]{0,2}\d){8,}/g, (m) => (/^(19|20)\d\d-[01]\d-[0-3]\d( \d\d)?$/.test(m) ? m : '[number]')],
];

export function isSecretName(name) {
  return SECRET_KEY.test(String(name).replace(/([a-z])([A-Z])/g, '$1_$2'));
}

/** Compile site patterns: a RegExp, a string, or { pattern, replace }. */
function compile(patterns) {
  return [].concat(patterns || []).map((entry) => {
    const own = entry && entry.pattern !== undefined;
    const pattern = own ? entry.pattern : entry;
    const re = pattern instanceof RegExp ? pattern : new RegExp(pattern);
    const flags = re.flags.replace(/[gy]/g, '') + 'g';
    return [new RegExp(re.source, flags), () => (own && entry.replace !== undefined ? String(entry.replace) : '[private]')];
  });
}

export function createMasker({ patterns } = {}) {
  const rules = [...compile(patterns), ...BUILT_IN];

  function text(input, limit = 1000) {
    let s;
    try { s = String(input); } catch { return '[unreadable]'; }
    if (s.length > RAW_LIMIT) {
      // Never keep half a word: a cut-off email or token would slip past the patterns.
      const cut = s.slice(0, RAW_LIMIT).replace(/\S+$/, '');
      s = cut ? cut + '…' : '[long text removed]';
    }
    for (const [re, to] of rules) s = s.replace(re, to);
    return s.length > limit ? s.slice(0, limit) + '…' : s;
  }

  function url(input, base) {
    let u;
    try { u = new URL(String(input), base); } catch { return text(input, 500); }
    if (!/^(https?|wss?|file):$/.test(u.protocol)) return `${u.protocol}[hidden]`;
    // Parameter names stay (they help debugging), every value goes.
    const query = u.search.slice(1).split('&').filter(Boolean)
      .map((part) => (part.includes('=') ? `${part.split('=')[0]}=[hidden]` : '[hidden]')).join('&');
    const origin = u.protocol === 'file:' ? 'file://' : `${u.protocol}//${u.host}`;
    return text(origin + u.pathname + (query && `?${query}`) + u.hash, 500);
  }

  return { text, url };
}
