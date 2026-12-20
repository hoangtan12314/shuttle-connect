import { resendSignUpCode, signUp } from 'aws-amplify/auth';
import { authErrorName } from '@/shared/lib';
import type { SignUpValues } from './schema';

// Failures of the resend that are not about the account itself.
const TRY_LATER = new Set([
  'LimitExceededException',
  'TooManyRequestsException',
  'NetworkError',
]);

export type SignUpOutcome = 'needs-confirmation' | 'unfinished-account';

export async function submitSignUp({
  fullName,
  email,
  password,
}: SignUpValues): Promise<SignUpOutcome> {
  try {
    await signUp({
      username: email,
      password,
      options: { userAttributes: { email, name: fullName }, autoSignIn: true },
    });
    return 'needs-confirmation';
  } catch (error) {
    if (authErrorName(error) !== 'UsernameExistsException') throw error;
    // Cognito doesn't say whether that account was ever confirmed. It only sends a new code to one
    // that wasn't: if that works, they left an earlier sign-up half way.
    try {
      await resendSignUpCode({ username: email });
    } catch (resendError) {
      // Asking too often, or no connection: that says nothing about the account, so show that
      // message instead of a wrong "email already used".
      if (TRY_LATER.has(authErrorName(resendError))) throw resendError;
      throw error; // a real, finished account
    }
    return 'unfinished-account';
  }
}
