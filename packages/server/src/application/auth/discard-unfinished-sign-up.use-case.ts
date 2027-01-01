import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DISCARD_SIGN_UP_LIMIT } from '@shuttle-connect/types';
import { RATE_LIMITER, type RateLimiter } from '../../domain/shared/rate-limit';
import { UNFINISHED_SIGN_UP_STORE, type UnfinishedSignUpStore } from '../../domain/user';

// Cognito keeps the password and name of a sign-up that was never verified, so whoever signs up
// with that email next would inherit them (and someone else may have chosen them). Deleting the
// leftover lets the next sign-up start clean. A confirmed account is never touched, and the caller
// learns nothing: every outcome looks the same.
@Injectable()
export class DiscardUnfinishedSignUpUseCase {
  constructor(
    @Inject(UNFINISHED_SIGN_UP_STORE) private signUps: UnfinishedSignUpStore,
    @Inject(RATE_LIMITER) private rateLimiter: RateLimiter,
  ) {}

  async execute(email: string): Promise<void> {
    // Hashed: the counter's key shouldn't be a list of who tried to sign up.
    const subject = `email:${createHash('sha256').update(email).digest('hex')}`;
    await this.rateLimiter.consume(subject, 'sign-up-discard', DISCARD_SIGN_UP_LIMIT);

    if (await this.signUps.isUnfinished(email)) await this.signUps.delete(email);
  }
}
