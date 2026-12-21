import type { Timestamp } from 'firebase/firestore';

export const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,20}$/;
export const WALLET_ID_PATTERN = /^PP-[0-9]{4}-[0-9]{4}$/;
export const UNLOCK_CODE_PATTERN = /^[0-9]{6}$/;
export const MAX_NOTE_LENGTH = 140;
export const MAX_DISPLAY_NAME_LENGTH = 60;

export function formatCurrency(cents: number, options?: { signed?: boolean; compact?: boolean }): string {
  const safe = Number.isFinite(cents) ? cents : 0;
  const absDollars = Math.abs(safe) / 100;
  const formatted = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: options?.compact && absDollars >= 1000 ? 0 : 2,
    maximumFractionDigits: options?.compact && absDollars >= 1000 ? 1 : 2,
  }).format(absDollars);

  if (options?.signed) {
    if (safe > 0) return `+${formatted}`;
    if (safe < 0) return `-${formatted}`;
  } else if (safe < 0) {
    return `-${formatted}`;
  }
  return formatted;
}

export function formatCurrencyWholeAndCents(cents: number): { whole: string; frac: string } {
  const safe = Math.max(0, Math.round(Number.isFinite(cents) ? cents : 0));
  const dollars = Math.floor(safe / 100);
  const rem = String(safe % 100).padStart(2, '0');
  return {
    whole: new Intl.NumberFormat('en-US').format(dollars),
    frac: rem,
  };
}

export function parseDollarInputToCents(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, '');
  if (!cleaned || !/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) return null;
  const cents = Math.round(value * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  return cents;
}

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^[@$]+/, '');
}

export function normalizeWalletId(raw: string): string {
  return raw.trim().toUpperCase();
}

export function generateWalletId(): string {
  const bytes = new Uint32Array(2);
  crypto.getRandomValues(bytes);
  const a = String(1000 + (bytes[0] % 9000));
  const b = String(1000 + (bytes[1] % 9000));
  return `PP-${a}-${b}`;
}

export function generateSixDigitCode(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(100000 + (buf[0] % 900000));
}

export function generateId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${Date.now()}_${hex}`;
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'PP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatTimestamp(ts: Timestamp | null | undefined): string {
  if (!ts) return 'Just now';
  const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatShortDate(ts: Timestamp | null | undefined): string {
  if (!ts) return 'Today';
  const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function formatRelativeTime(ts: Timestamp | null | undefined): string {
  if (!ts) return 'just now';
  const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 45) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return formatShortDate(ts);
}

export function getFriendlyError(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof Error) {
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error) {
        if (parsed.error.toLowerCase().includes('insufficient permissions')) {
          return 'Action denied by wallet security rules. Please verify your account status.';
        }
        return parsed.error;
      }
    } catch {
      // Not JSON wrapped error
    }
    if (error.message.includes('popup-closed-by-user')) {
      return 'Sign-in window was closed before completing.';
    }
    if (error.message.includes('popup-blocked')) {
      return 'Pop-up was blocked by your browser. Allow pop-ups to sign in.';
    }
    if (error.message.includes('auth/unauthorized-domain')) {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `Sign-in is blocked because "${host}" is not listed under Authorized domains in Firebase Authentication settings.`;
    }
    if (error.message.toLowerCase().includes('insufficient permissions')) {
      return 'Action denied by wallet security rules.';
    }
    return error.message;
  }
  return fallback;
}
