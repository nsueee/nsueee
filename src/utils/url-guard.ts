import siteConfig from '../data/site-config.json';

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
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (!decoded.startsWith('/media/events/')) return null;
  if (decoded.includes('..') || decoded.includes('\\')) return null;
  return decoded;
}
