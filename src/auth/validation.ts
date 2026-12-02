const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmailFormat(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length <= 254 && EMAIL_RE.test(trimmed);
}

export const MIN_PASSWORD_LENGTH = 8;

export function validatePasswordLength(password: string): boolean {
  return password.length >= MIN_PASSWORD_LENGTH;
}

/**
 * Returns an in-app path (single leading slash) or "/". Rejects protocol-relative
 * URLs, schemes, backslashes and control characters, so a redirect parameter
 * cannot send the user to another site.
 */
export function sanitizeRedirectTarget(target: string | null | undefined): string {
  if (typeof target !== 'string' || target.length === 0) return '/';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(target)) return '/';
  if (!target.startsWith('/') || target.startsWith('//')) return '/';
  return target;
}

/** Strips token-like and email values from text before it reaches logs. */
export function redactSecrets(text: string): string {
  return text
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, '[redacted-token]')
    .replace(/(access_token|refresh_token|apikey|password)=([^&\s]+)/gi, '$1=[redacted]')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[redacted-email]');
}
