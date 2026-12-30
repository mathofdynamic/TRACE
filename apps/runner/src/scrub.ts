const patterns = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/g, // Telegram bot token
  /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/g,
  /\bsk-[A-Za-z0-9_-]{20,}\b/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  /\bAIza[A-Za-z0-9_-]{35}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g,
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@[^\s]+/gi, // credentials inside a URL
];
const assignment =
  /\b((?:[A-Z0-9_]*(?:PASSWORD|PASSWD|SECRET|TOKEN|API_?KEY|PRIVATE_?KEY))\s*[=:]\s*)("[^"\n]+"|'[^'\n]+'|[^\s,;]+)/gi;

/** Last line of defence before text leaves this machine for a group chat. */
export function scrub(text: string, known: string[] = []) {
  let clean = text;
  for (const value of known) if (value.length >= 8) clean = clean.replaceAll(value, '[hidden]');
  for (const pattern of patterns) clean = clean.replace(pattern, '[hidden]');
  return clean.replace(assignment, '$1[hidden]');
}
