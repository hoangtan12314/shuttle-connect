import { RateLimitExceededError } from '../../domain/shared/errors';
import { DiscardUnfinishedSignUpUseCase } from './discard-unfinished-sign-up.use-case';

describe('DiscardUnfinishedSignUpUseCase', () => {
  const signUps = { isUnfinished: jest.fn(), delete: jest.fn() };
  const rateLimiter = { consume: jest.fn() };
  const useCase = new DiscardUnfinishedSignUpUseCase(signUps, rateLimiter);

  beforeEach(() => jest.resetAllMocks());

  it('deletes a sign-up that was never verified', async () => {
    signUps.isUnfinished.mockResolvedValue(true);

    await useCase.execute('mai@example.com');

    expect(signUps.delete).toHaveBeenCalledWith('mai@example.com');
  });

  it('never deletes a confirmed account or a missing one', async () => {
    signUps.isUnfinished.mockResolvedValue(false);

    await useCase.execute('mai@example.com');

    expect(signUps.delete).not.toHaveBeenCalled();
  });

  it('counts against a hash of the email, not the email itself', async () => {
    await useCase.execute('mai@example.com');

    const [subject, action] = rateLimiter.consume.mock.calls[0] as string[];
    expect(subject).toMatch(/^email:[0-9a-f]{64}$/);
    expect(action).toBe('sign-up-discard');
  });

  it('does nothing once over the limit', async () => {
    rateLimiter.consume.mockRejectedValue(
      new RateLimitExceededError('sign-up-discard', new Date()),
    );

    await expect(useCase.execute('mai@example.com')).rejects.toThrow(RateLimitExceededError);
    expect(signUps.isUnfinished).not.toHaveBeenCalled();
  });
});
