import { SkillLevel } from "../enums";

export interface UserItemResponse {
  id: string;
  fullName: string;
  email: string;
  skillLevel: SkillLevel;
  createdAt: string;
  // False until the user completes first-login onboarding (PATCH /api/v1/users/me/onboarding), where
  // they pick their skill level.
  onboarded: boolean;
}

export interface UpdateProfileInput {
  skillLevel?: SkillLevel,
  fullName?: string
}

export interface CompleteOnboardingInput {
  // Collected at sign-up, so normally left out: the stored name is kept.
  fullName?: string;
  skillLevel: SkillLevel;
}
