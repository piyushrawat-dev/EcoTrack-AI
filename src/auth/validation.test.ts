import { describe, expect, it } from 'vitest';
import {
  normalizeDisplayName,
  redactSecrets,
  sanitizeRedirectTarget,
  validateDisplayName,
  validateEmailFormat,
  validatePasswordLength,
} from './validation';

describe('validation', () => {
  it('validates email format', () => {
    expect(validateEmailFormat('a@b.co')).toBe(true);
    for (const bad of ['', 'a', 'a@b', '@b.co', 'a b@c.co']) expect(validateEmailFormat(bad)).toBe(false);
  });
  it('validates and normalizes display names', () => {
    expect(normalizeDisplayName('  Ann   Lee ')).toBe('Ann Lee');
    for (const ok of ['Ann', ' Ann Lee ', 'x'.repeat(80)]) expect(validateDisplayName(ok)).toBe(true);
    for (const bad of ['', '   ', 'x'.repeat(81), 'a\u0007b']) expect(validateDisplayName(bad)).toBe(false);
  });

  it('requires 8+ character passwords', () => {
    expect(validatePasswordLength('1234567')).toBe(false);
    expect(validatePasswordLength('12345678')).toBe(true);
  });
  it('only returns in-app redirect targets', () => {
    expect(sanitizeRedirectTarget('/account')).toBe('/account');
    for (const bad of ['//evil.com', 'https://x', 'javascript:alert(1)', '/\\evil', '', null, undefined, '/a\nb']) {
      expect(sanitizeRedirectTarget(bad)).toBe('/');
    }
  });
  it('redacts tokens and emails', () => {
    expect(redactSecrets('access_token=abc user a@b.co')).toBe('access_token=[redacted] user [redacted-email]');
  });
});
