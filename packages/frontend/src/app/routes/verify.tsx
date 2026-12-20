import { createFileRoute } from '@tanstack/react-router';
import { VerifyEmailPage } from '@/pages/verify-email';

export const Route = createFileRoute('/verify')({
  component: VerifyEmailPage,
  staticData: { bare: true, authFlow: true },
});
