import { resendSignUpCode, signIn } from 'aws-amplify/auth';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { submitSignIn } from './submit-sign-in';

vi.mock('aws-amplify/auth', () => ({
  signIn: vi.fn(),
  resendSignUpCode: vi.fn(),
}));

const values = { email: 'an@example.com', password: 'x' };
const cognitoError = (name: string) => Object.assign(new Error(name), { name });

describe('submitSignIn', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('sends an unconfirmed user a new code instead of failing', async () => {
    vi.mocked(signIn).mockResolvedValue({
      isSignedIn: false,
      nextStep: { signInStep: 'CONFIRM_SIGN_UP' },
    });

    await expect(submitSignIn(values)).resolves.toBe('needs-confirmation');
    expect(resendSignUpCode).toHaveBeenCalledWith({ username: values.email });
  });

  it('still goes to the code screen when the resend is refused', async () => {
    vi.mocked(signIn).mockRejectedValue(
      cognitoError('UserNotConfirmedException'),
    );
    vi.mocked(resendSignUpCode).mockRejectedValue(
      cognitoError('LimitExceededException'),
    );

    await expect(submitSignIn(values)).resolves.toBe('needs-confirmation');
  });

  it('passes a wrong password on to the form', async () => {
    vi.mocked(signIn).mockRejectedValue(cognitoError('NotAuthorizedException'));

    await expect(submitSignIn(values)).rejects.toThrow(
      'NotAuthorizedException',
    );
    expect(resendSignUpCode).not.toHaveBeenCalled();
  });
});
