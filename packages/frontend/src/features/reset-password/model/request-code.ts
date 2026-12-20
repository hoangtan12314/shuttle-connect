import { resetPassword } from 'aws-amplify/auth';
import { authErrorName } from '@/shared/lib';

/** Asks Cognito to email a reset code. An unknown email is reported as success, so this page can't
 *  be used to find out who has an account. */
export async function requestResetCode(email: string): Promise<void> {
  try {
    await resetPassword({ username: email });
  } catch (error) {
    if (authErrorName(error) !== 'UserNotFoundException') throw error;
  }
}
