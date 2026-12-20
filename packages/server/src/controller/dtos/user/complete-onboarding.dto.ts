import { IsEnum, IsString, Length, ValidateIf } from 'class-validator';
import { CompleteOnboardingInput, SkillLevel } from '@shuttle-connect/types';
import { MAX_NAME_LENGTH, MIN_NAME_LENGTH } from '../../../domain/user';

// The level is required. The name may be left out (sign-up already collected it); if sent, it must
// be valid -- ValidateIf rather than @IsOptional, so an explicit null is still rejected.
export class CompleteOnboardingDto implements CompleteOnboardingInput {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Length(MIN_NAME_LENGTH, MAX_NAME_LENGTH)
  fullName?: string;

  @IsEnum(SkillLevel)
  skillLevel!: SkillLevel;
}
