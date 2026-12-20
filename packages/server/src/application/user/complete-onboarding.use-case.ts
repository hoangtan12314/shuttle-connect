import { Inject, Injectable } from '@nestjs/common';
import { CompleteOnboardingInput, UserItemResponse } from '@shuttle-connect/types';
import { User, USER_REPOSITORY, type UserRepository } from '../../domain/user';

// First-login onboarding: the user picks a skill level (provisioning defaults to BEGINNER) and is
// marked onboarded. The name normally comes from sign-up through the ID token, so it is optional
// here. Separate from UpdateProfileUseCase on purpose: the level is required and completing this is
// its own action (it sets the flag).
@Injectable()
export class CompleteOnboardingUseCase {
  constructor(@Inject(USER_REPOSITORY) private userRepository: UserRepository) {}

  async execute(userId: string, input: CompleteOnboardingInput): Promise<UserItemResponse> {
    const fullName = input.fullName?.trim(); // "   " must not count as a name
    if (fullName !== undefined) User.assertValidFullName(fullName);

    return this.userRepository.completeOnboarding(userId, {
      fullName,
      skillLevel: input.skillLevel,
    });
  }
}
