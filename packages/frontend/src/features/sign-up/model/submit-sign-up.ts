import { signUp } from 'aws-amplify/auth';
import { ApiError, apiRequest } from '@/shared/api';
import { authErrorName } from '@/shared/lib';
import type { SignUpValues } from './schema';

// Borrows Cognito's error names, so the form shows its own messages for them.
const named = (name: string, message: string) =>
  Object.assign(new Error(message), { name });

// Deletes the account only if its email was never verified. Answers the same either way. If the
// call fails for any reason the user can't act on, `exists` is rethrown: the email is still taken.
async function discardUnfinishedSignUp(
  email: string,
  exists: unknown,
): Promise<void> {
  try {
    await apiRequest('/auth/discard-unfinished-sign-up', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 429) {
      throw named('TooManyRequestsException', error.message);
    }
    // What fetch throws when the request never reached the server.
    if (error instanceof TypeError) {
      throw named('NetworkError', error.message);
    }
    throw exists;
  }
}

export async function submitSignUp({
  fullName,
  email,
  password,
}: SignUpValues): Promise<void> {
  const create = () =>
    signUp({
      username: email,
      password,
      options: { userAttributes: { email, name: fullName }, autoSignIn: true },
    });

  try {
    await create();
  } catch (error) {
    if (authErrorName(error) !== 'UsernameExistsException') throw error;
    // Either a finished account, or a sign-up left half way, which still holds the password and
    // name typed then (maybe by someone else). The server removes the second kind, so trying
    // again creates it with THIS password. A finished account is kept and fails the same way.
    await discardUnfinishedSignUp(email, error);
    await create();
  }
}
