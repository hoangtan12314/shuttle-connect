import { useEffect } from 'react';
import { Hub } from 'aws-amplify/utils';
import { refreshAuth } from '@/features/auth';

/** Keeps the auth state in step with Amplify: on load, and whenever it reports a sign-in, a
 *  sign-out or a token it could no longer refresh. */
export function AuthSync() {
  useEffect(() => {
    void refreshAuth();
    return Hub.listen('auth', ({ payload }) => {
      if (
        payload.event === 'signedIn' ||
        payload.event === 'signedOut' ||
        payload.event === 'tokenRefresh_failure'
      ) {
        void refreshAuth();
      }
    });
  }, []);
  return null;
}
