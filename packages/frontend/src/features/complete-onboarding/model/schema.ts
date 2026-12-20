// features/complete-onboarding/model: Zod schema for the skill level step. Built from a factory
// taking the active translations so validation messages follow the UI language. Server-side rules
// (CompleteOnboardingDto) stay the real backstop.
import { z } from 'zod';
import { SkillLevel } from '@shuttle-connect/types';
import type { Messages } from '@/shared/i18n';

export function makeOnboardingSchema(t: Messages) {
  return z.object({
    // No default and no .coerce: the picker hands over a real SkillLevel number or nothing.
    skillLevel: z.enum(SkillLevel, { error: t.levelReq }),
  });
}

export type OnboardingFormValues = z.infer<
  ReturnType<typeof makeOnboardingSchema>
>;
