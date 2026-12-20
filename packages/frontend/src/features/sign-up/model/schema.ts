import { z } from 'zod';
import { MAX_FULL_NAME_LENGTH } from '@shuttle-connect/types';
import type { Messages } from '@/shared/i18n';
import { emailField, newPasswordField } from '@/shared/lib';

export function makeSignUpSchema(t: Messages) {
  return z.object({
    // Becomes the Cognito `name` attribute, which the server copies into the profile.
    fullName: z.string().trim().min(1, t.nameReq).max(MAX_FULL_NAME_LENGTH),
    email: emailField(t),
    password: newPasswordField(t),
  });
}

export type SignUpValues = z.infer<ReturnType<typeof makeSignUpSchema>>;
