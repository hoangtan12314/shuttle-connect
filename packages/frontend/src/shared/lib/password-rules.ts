import type { Messages } from '@/shared/i18n';

// Mirrors the user pool's password policy (Cognito's default, set by infra/auth.ts). Cognito is the
// real check; this only tells the user before they submit. "Symbol" is Cognito's own list.
const SYMBOL = /[\^$*.[\]{}()?"!@#%&/\\,><':;|_~`+=-]/;

export const PASSWORD_RULES: {
  label: keyof Pick<Messages, 'pwLen' | 'pwCase' | 'pwNum' | 'pwSym'>;
  test: (password: string) => boolean;
}[] = [
  { label: 'pwLen', test: (p) => p.length >= 8 },
  { label: 'pwCase', test: (p) => /[A-Z]/.test(p) && /[a-z]/.test(p) },
  { label: 'pwNum', test: (p) => /\d/.test(p) },
  { label: 'pwSym', test: (p) => SYMBOL.test(p) },
];

export const isValidPassword = (password: string): boolean =>
  password.trim() === password &&
  PASSWORD_RULES.every((rule) => rule.test(password));
