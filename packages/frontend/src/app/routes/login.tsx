import { createFileRoute } from '@tanstack/react-router';
import { LoginPage } from '@/pages/login';
import { safeRedirect } from '@/shared/lib';

export const Route = createFileRoute('/login')({
  // `redirect`: where to return to after signing in. Checked, never trusted.
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => {
    const target = safeRedirect(search.redirect);
    return target === '/' ? {} : { redirect: target };
  },
  component: LoginPage,
  staticData: { bare: true, authFlow: true },
});
