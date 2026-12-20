import { signOut as amplifySignOut } from 'aws-amplify/auth';
import { useAuthPromptStore } from '@/shared/lib';
import { useAuthStore } from './auth-store';

export function useAuthUser() {
  const status = useAuthStore((state) => state.status);

  const signOut = async () => {
    // Set synchronously, before anything async -- see auth-prompt-store.ts's comment on
    // isSigningOut for why: isAuthenticated flips to false, which the root layout's requiresAuth
    // gate would otherwise treat as "needs the sign-in prompt," right as we're intentionally
    // leaving anyway.
    useAuthPromptStore.getState().startSigningOut();
    try {
      await amplifySignOut();
      // A full load, so nothing cached for this user survives into the next sign-in.
      window.location.assign('/');
    } catch (err) {
      // We're not leaving -- don't leave the app convinced a sign-out is still in progress.
      useAuthPromptStore.getState().stopSigningOut();
      throw err;
    }
  };

  return {
    isAuthenticated: status === 'authenticated',
    isLoading: status === 'loading',
    signOut,
  };
}
