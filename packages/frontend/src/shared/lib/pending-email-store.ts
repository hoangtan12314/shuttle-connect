// The email waiting for a code, carried from sign-in/sign-up to /verify. Not in the URL (personal
// data doesn't belong in history or logs); sessionStorage so a reload keeps it.
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const usePendingEmailStore = create<{
  email: string | null;
  // The account was left unfinished by an earlier sign-up. Its password is the one chosen THEN:
  // the password typed just now was thrown away, and might not even be this person's. So after
  // verifying, they choose a password again instead of logging in.
  resumed: boolean;
  setEmail: (email: string | null, resumed?: boolean) => void;
}>()(
  persist(
    (set) => ({
      email: null,
      resumed: false,
      setEmail: (email, resumed = false) => set({ email, resumed }),
    }),
    {
      name: 'shuttle-connect-pending-email',
      storage: createJSONStorage(() => sessionStorage),
    },
  ),
);
