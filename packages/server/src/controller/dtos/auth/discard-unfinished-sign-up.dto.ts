import { Transform } from 'class-transformer';
import { IsEmail, MaxLength } from 'class-validator';
import { DiscardUnfinishedSignUpInput } from '@shuttle-connect/types';

export class DiscardUnfinishedSignUpDto implements DiscardUnfinishedSignUpInput {
  // Normalised the way the sign-up form does it, so changing the case can't dodge the limit.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email!: string;
}
