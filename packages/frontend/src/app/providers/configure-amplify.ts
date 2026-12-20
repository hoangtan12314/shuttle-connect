// Only Amplify's Auth category is used: it talks to our Cognito user pool (SRP sign-in, sign-up,
// codes, password reset) and keeps the tokens in localStorage, refreshing them itself. Imported for
// its side effect, before anything can ask for a token.
import { Amplify } from 'aws-amplify';
import { CONFIG } from '@/shared/config';

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: CONFIG.cognitoUserPoolId,
      userPoolClientId: CONFIG.cognitoClientId,
    },
  },
});

// Tokens stored by the previous (hosted page) sign-in are never read again.
for (const key of Object.keys(localStorage)) {
  if (key.startsWith('oidc.')) localStorage.removeItem(key);
}
