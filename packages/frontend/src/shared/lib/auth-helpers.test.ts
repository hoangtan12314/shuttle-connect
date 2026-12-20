import { describe, expect, it } from 'vitest';
import { authErrorKey } from './auth-errors';
import { isValidPassword } from './password-rules';
import { safeRedirect } from './safe-redirect';

const cognitoError = (name: string, message = '') =>
  Object.assign(new Error(message), { name });

describe('safeRedirect', () => {
  it.each(['/activity', '/sessions/abc?tab=1'])('keeps %s', (path) => {
    expect(safeRedirect(path)).toBe(path);
  });

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    '/\r/evil.example',
    '/ /evil.example',
    '/\u0000/evil.example',
    'javascript:alert(1)',
    undefined,
    42,
  ])('sends %s home', (target) => {
    expect(safeRedirect(target)).toBe('/');
  });
});

describe('isValidPassword', () => {
  it('accepts a password meeting every pool rule', () => {
    expect(isValidPassword('Abcdef1!')).toBe(true);
  });

  it.each([
    ['too short', 'Ab1!'],
    ['no capital', 'abcdef1!'],
    ['no number', 'Abcdefg!'],
    ['no symbol', 'Abcdefg1'],
    ['a letter that is not a Cognito symbol', 'Abcdef1é'],
    ['a leading space', ' Abcdef1!'],
  ])('rejects %s', (_case, password) => {
    expect(isValidPassword(password)).toBe(false);
  });
});

describe('authErrorKey', () => {
  it('gives a wrong password and an unknown email the same message', () => {
    expect(authErrorKey(cognitoError('NotAuthorizedException'))).toBe(
      authErrorKey(cognitoError('UserNotFoundException')),
    );
  });

  it('tells a lockout apart from a wrong password', () => {
    const locked = cognitoError(
      'NotAuthorizedException',
      'Password attempts exceeded',
    );
    expect(authErrorKey(locked)).toBe('errTooMany');
  });

  it('falls back to a generic message', () => {
    expect(authErrorKey(cognitoError('SomethingNewException'))).toBe(
      'errGeneric',
    );
    expect(authErrorKey('not an error')).toBe('errGeneric');
  });
});
