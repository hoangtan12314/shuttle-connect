// app/routes: '/onboarding' -> one-time first-login profile step (skill level). Full-screen,
// like the sign-in pages. The onboarding gate itself lives in __root.tsx.
import { createFileRoute } from '@tanstack/react-router';
import { OnboardingPage } from '@/pages/onboarding';

export const Route = createFileRoute('/onboarding')({
  component: OnboardingPage,
  staticData: { bare: true, authFlow: true },
});
