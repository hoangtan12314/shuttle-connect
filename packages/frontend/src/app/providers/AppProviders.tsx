import { createRouter, RouterProvider } from '@tanstack/react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import './configure-amplify';
import { queryClient } from '@/shared/api';
import { routeTree } from '../routeTree.gen';
import { Toaster } from '@/shared/ui/sonner';
import { AuthSync } from './AuthSync';

const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
  // Per-route flags read by the root layout. `bare`: render the route full-screen, without
  // AppShell's sidebar/top bar/bottom nav (e.g. /login).
  interface StaticDataRouteOption {
    bare?: boolean;
    // Part of the sign-in flow itself (/login, /signup, /onboarding, ...): the root layout's onboarding gate
    // must not redirect away from these, or a new user could never finish signing in.
    authFlow?: boolean;
    // Signed-in-only page (e.g. /activity, /notifications, /sessions/new). The root layout
    // redirects a signed-out visitor to "/" and opens AuthPromptModal instead of rendering it.
    requiresAuth?: boolean;
  }
}

export function AppProviders() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthSync />
      <Toaster />
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
