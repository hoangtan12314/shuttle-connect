// Turns a Cognito error (by its `name`) into a translated message key. Wrong password and unknown
// email deliberately share one message, so sign-in doesn't reveal who has an account.
import type { Messages } from '@/shared/i18n';

export const authErrorName = (error: unknown): string =>
  error instanceof Error ? error.name : '';

const KEYS = {
  NotAuthorizedException: 'errBadCredentials',
  UserNotFoundException: 'errBadCredentials',
  UsernameExistsException: 'errUserExists',
  CodeMismatchException: 'codeErr',
  ExpiredCodeException: 'errCodeExpired',
  LimitExceededException: 'errTooMany',
  TooManyRequestsException: 'errTooMany',
  TooManyFailedAttemptsException: 'errTooMany',
  InvalidPasswordException: 'errWeakPassword',
  NetworkError: 'errNetwork',
} as const satisfies Record<string, keyof Messages>;

export function authErrorKey(error: unknown) {
  // Cognito reports a lockout as NotAuthorized too; only the message tells them apart.
  if (error instanceof Error && /attempts exceeded/i.test(error.message)) {
    return 'errTooMany' as const;
  }
  return KEYS[authErrorName(error) as keyof typeof KEYS] ?? 'errGeneric';
}
