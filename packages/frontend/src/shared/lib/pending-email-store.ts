// The email waiting for a code, carried from sign-in/sign-up to /verify. Not in the URL (personal
// data doesn't belong in history or logs); sessionStorage so a reload keeps it.
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const usePendingEmailStore = create<{
  email: string | null;
  setEmail: (email: string | null) => void;
}>()(
  persist(
    (set) => ({
      email: null,
      setEmail: (email) => set({ email }),
    }),
    {
      name: 'shuttle-connect-pending-email',
      storage: createJSONStorage(() => sessionStorage),
    },
  ),
);
