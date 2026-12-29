const BASE_HOSTNAMES = new Set([
  'www.h4sxmy.xyz',
  'h4sxmy.xyz',
  'review.h4sxmy.xyz'
]);

const VERCEL_H4SX_HOST = /^h4sx[-a-z0-9]*\.vercel\.app$/i;

function envHostnames() {
  const hosts = new Set();
  for (const raw of [
    process.env.VERCEL_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.ALLOWED_EXTRA_HOSTNAMES
  ]) {
    if (!raw) continue;
    for (const part of String(raw).split(',')) {
      const host = part.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
      if (host) hosts.add(host);
    }
  }
  return hosts;
}

export function isAllowedHostname(hostname) {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host) return false;
  return BASE_HOSTNAMES.has(host) || VERCEL_H4SX_HOST.test(host) || envHostnames().has(host);
}

export function isAllowedOrigin(origin) {
  const raw = String(origin || '').trim();
  if (!raw) return false;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return false;
    return isAllowedHostname(url.hostname);
  } catch {
    return false;
  }
}

export const ALLOWED_ORIGINS = { has: isAllowedOrigin };
export const ALLOWED_HOSTNAMES = { has: isAllowedHostname };
