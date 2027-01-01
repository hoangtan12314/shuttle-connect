import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import { Resource } from 'sst';

export const COGNITO_CLIENT = Symbol('CognitoIdentityProviderClient');
export const USER_POOL_ID = Symbol('UserPoolId');

export const CognitoClientProvider = {
  provide: COGNITO_CLIENT,
  useFactory: () => new CognitoIdentityProviderClient({}),
};

export const UserPoolIdProvider = {
  provide: USER_POOL_ID,
  // The auth Lambda gets the id as a plain variable instead of linking the pool: a link grants
  // every Cognito action on it (infra/function.ts). Elsewhere (`sst shell`) the link is there.
  useFactory: (): string => process.env.USER_POOL_ID ?? Resource['shuttle-connect-user-pool'].id,
};
