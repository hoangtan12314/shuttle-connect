// Sign-ups whose email was never verified, held by the identity provider.
export interface UnfinishedSignUpStore {
  // True only for an account that exists and was never confirmed.
  isUnfinished(email: string): Promise<boolean>;
  // Removing one that is already gone is not an error.
  delete(email: string): Promise<void>;
}

export const UNFINISHED_SIGN_UP_STORE = Symbol('UnfinishedSignUpStore');
