import siteConfig from '../data/site-config.json';

const MEDIA_EVENT_PATH_RE = /^\/media\/events\/(?:ieee-sb|ieee-pes|ieee-wie|ieee-ias|acm)\/[a-z0-9][a-z0-9-]*\.webp$/i;

function matchesAllowedDomain(hostname: string, allowlist: string[]): boolean {
  const host = hostname.toLowerCase();
  return allowlist.some((d) => {
    const clean = d.toLowerCase();
    return host === clean || host.endsWith('.' + clean);
  });
}

export function isSafeAllowedUrl(raw: string | undefined | null, extraDomains: string[] = []): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return matchesAllowedDomain(parsed.hostname, [...siteConfig.allowedDomains, ...extraDomains]);
  } catch {
    return false;
  }
}

export function sanitizeHref(raw: string | undefined | null, allowEventDomains = false): string | null {
  if (!raw) return null;
  const extra = allowEventDomains ? siteConfig.eventRegistrationDomains : [];
  if (!isSafeAllowedUrl(raw, extra)) return null;
  return raw;
}

export function safeMediaPath(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  if (raw.includes('%') || raw.includes('\0') || raw.includes('?') || raw.includes('#') || raw.includes('\\') || raw.includes('..')) {
    return null;
  }
  return MEDIA_EVENT_PATH_RE.test(raw) ? raw : null;
}
