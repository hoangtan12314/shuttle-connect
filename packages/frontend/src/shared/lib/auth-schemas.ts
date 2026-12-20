// Field rules shared by the sign-in, sign-up and password reset forms. Factories, so messages follow
// the UI language.
import { z } from 'zod';
import type { Messages } from '@/shared/i18n';
import { isValidPassword } from './password-rules';

// Lowercased: the user pool ignores case, and this keeps what we show and resend consistent.
export const emailField = (t: Messages) =>
  z.string().trim().toLowerCase().pipe(z.email(t.emailErr));

export const newPasswordField = (t: Messages) =>
  z.string().refine(isValidPassword, t.errWeakPassword);

export const CODE_LENGTH = 6;
export const codeField = (t: Messages) =>
  z.string().length(CODE_LENGTH, t.codeLenErr);
