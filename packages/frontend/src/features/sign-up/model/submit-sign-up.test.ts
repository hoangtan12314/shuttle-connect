import { signUp } from 'aws-amplify/auth';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest } from '@/shared/api';
import { submitSignUp } from './submit-sign-up';

vi.mock('aws-amplify/auth', () => ({ signUp: vi.fn() }));
vi.mock('@/shared/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/api')>()),
  apiRequest: vi.fn(),
}));

const values = {
  fullName: 'An',
  email: 'an@example.com',
  password: 'Abcdef1!',
};
const cognitoError = (name: string) => Object.assign(new Error(name), { name });
const exists = () => cognitoError('UsernameExistsException');

describe('submitSignUp', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('sends the name to Cognito, which the server reads from the ID token', async () => {
    await submitSignUp(values);

    expect(signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          userAttributes: { email: values.email, name: values.fullName },
        }),
      }),
    );
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it('discards an unfinished sign-up and creates it again', async () => {
    vi.mocked(signUp).mockRejectedValueOnce(exists());

    await expect(submitSignUp(values)).resolves.toBeUndefined();

    expect(apiRequest).toHaveBeenCalledWith(
      '/auth/discard-unfinished-sign-up',
      { method: 'POST', body: JSON.stringify({ email: values.email }) },
    );
    expect(signUp).toHaveBeenCalledTimes(2);
  });

  it('reports a finished account as already existing', async () => {
    vi.mocked(signUp).mockRejectedValue(exists());

    await expect(submitSignUp(values)).rejects.toThrow(
      'UsernameExistsException',
    );
    expect(signUp).toHaveBeenCalledTimes(2);
  });

  it('shows the server limit as "too many attempts"', async () => {
    vi.mocked(signUp).mockRejectedValue(exists());
    vi.mocked(apiRequest).mockRejectedValue(
      new ApiError({
        code: 'RATE_LIMITED',
        statusCode: 429,
        message: 'slow down',
      }),
    );

    await expect(submitSignUp(values)).rejects.toMatchObject({
      name: 'TooManyRequestsException',
    });
    expect(signUp).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'a server error',
      new ApiError({ code: 'INTERNAL', statusCode: 500, message: 'boom' }),
      'UsernameExistsException',
    ],
    ['no network', new TypeError('Failed to fetch'), 'NetworkError'],
  ])('when the discard fails with %s', async (_case, failure, name) => {
    vi.mocked(signUp).mockRejectedValue(exists());
    vi.mocked(apiRequest).mockRejectedValue(failure);

    await expect(submitSignUp(values)).rejects.toMatchObject({ name });
    expect(signUp).toHaveBeenCalledTimes(1);
  });
});
