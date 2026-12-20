import { resendSignUpCode, signUp } from 'aws-amplify/auth';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { submitSignUp } from './submit-sign-up';

vi.mock('aws-amplify/auth', () => ({
  signUp: vi.fn(),
  resendSignUpCode: vi.fn(),
}));

const values = {
  fullName: 'An',
  email: 'an@example.com',
  password: 'Abcdef1!',
};
const cognitoError = (name: string) => Object.assign(new Error(name), { name });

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
  });

  it('resumes a sign-up that was never confirmed', async () => {
    vi.mocked(signUp).mockRejectedValue(
      cognitoError('UsernameExistsException'),
    );

    await expect(submitSignUp(values)).resolves.toBe('unfinished-account');
  });

  it('reports a finished account as already existing', async () => {
    vi.mocked(signUp).mockRejectedValue(
      cognitoError('UsernameExistsException'),
    );
    vi.mocked(resendSignUpCode).mockRejectedValue(
      cognitoError('InvalidParameterException'),
    );

    await expect(submitSignUp(values)).rejects.toThrow(
      'UsernameExistsException',
    );
  });

  it.each([
    'LimitExceededException',
    'TooManyRequestsException',
    'NetworkError',
  ])(
    'does not call the account finished when the resend fails with %s',
    async (name) => {
      vi.mocked(signUp).mockRejectedValue(
        cognitoError('UsernameExistsException'),
      );
      vi.mocked(resendSignUpCode).mockRejectedValue(cognitoError(name));

      await expect(submitSignUp(values)).rejects.toThrow(name);
    },
  );
});
