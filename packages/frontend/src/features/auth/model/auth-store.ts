// features/auth/model: "is someone signed in?" as app state. Amplify owns the tokens; this only
// mirrors the answer so components can render from it.
import { fetchAuthSession } from 'aws-amplify/auth';
import { create } from 'zustand';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export const useAuthStore = create<{ status: AuthStatus }>(() => ({
  status: 'loading',
}));

/** Asks Amplify (which refreshes an expired token first) and stores the answer. Await it after
 *  signing in, before navigating to a page that requires auth. */
export async function refreshAuth(): Promise<void> {
  let signedIn = false;
  try {
    const { tokens } = await fetchAuthSession();
    signedIn = tokens?.idToken !== undefined;
  } catch {
    // An expired or revoked refresh token: signed out.
  }
  useAuthStore.setState({ status: signedIn ? 'authenticated' : 'anonymous' });
}
