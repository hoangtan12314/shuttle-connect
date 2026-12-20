import { z } from 'zod';
import type { Messages } from '@/shared/i18n';
import { emailField } from '@/shared/lib';

export function makeSignInSchema(t: Messages) {
  return z.object({
    email: emailField(t),
    // No strength rules here: this checks an existing password.
    password: z.string().min(1, t.pwReq),
  });
}

export type SignInValues = z.infer<ReturnType<typeof makeSignInSchema>>;
