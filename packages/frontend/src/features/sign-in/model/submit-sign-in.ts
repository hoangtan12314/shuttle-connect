import { resendSignUpCode, signIn } from 'aws-amplify/auth';
import { authErrorName } from '@/shared/lib';
import type { SignInValues } from './schema';

export type SignInOutcome = 'signed-in' | 'needs-confirmation' | 'needs-reset';

/** Signs in, and sorts out the answers that aren't "yes" or "no": an unconfirmed account gets a
 *  fresh code, so someone who left sign-up half way can finish it from here. */
export async function submitSignIn({
  email,
  password,
}: SignInValues): Promise<SignInOutcome> {
  try {
    const { isSignedIn, nextStep } = await signIn({
      username: email,
      password,
    });
    if (isSignedIn) return 'signed-in';
    if (nextStep.signInStep === 'CONFIRM_SIGN_UP') return askForNewCode(email);
    if (nextStep.signInStep === 'RESET_PASSWORD') return 'needs-reset';
    throw new Error(`Unsupported sign-in step ${nextStep.signInStep}`);
  } catch (error) {
    // This browser already holds a session: nothing to do.
    if (authErrorName(error) === 'UserAlreadyAuthenticatedException') {
      return 'signed-in';
    }
    if (authErrorName(error) === 'UserNotConfirmedException') {
      return askForNewCode(email);
    }
    throw error;
  }
}

async function askForNewCode(email: string): Promise<'needs-confirmation'> {
  try {
    await resendSignUpCode({ username: email });
  } catch {
    // Probably sent too recently. The code screen has its own resend button.
  }
  return 'needs-confirmation';
}
