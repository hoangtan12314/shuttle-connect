import { Link, Navigate, useNavigate } from '@tanstack/react-router';
import { Mail } from 'lucide-react';
import { toast } from 'sonner';
import { refreshAuth, useAuthUser } from '@/features/auth';
import {
  ConfirmSignUpForm,
  type ConfirmOutcome,
} from '@/features/confirm-sign-up';
import { AuthLayout } from '@/widgets/auth-layout';
import { usePendingEmailStore } from '@/shared/lib';
import { useT } from '@/shared/i18n';

export function VerifyEmailPage() {
  const t = useT();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuthUser();
  const email = usePendingEmailStore((state) => state.email);
  const resumed = usePendingEmailStore((state) => state.resumed);
  const setPendingEmail = usePendingEmailStore((state) => state.setEmail);

  if (isAuthenticated) return <Navigate to="/" replace />;
  // Opened directly, with nothing to verify. Logging in brings an unfinished account back here.
  if (!email) return <Navigate to="/login" replace />;

  const onDone = async (outcome: ConfirmOutcome) => {
    if (outcome === 'signed-in') {
      setPendingEmail(null);
      await refreshAuth();
      return;
    }
    // An unfinished account keeps the password from its first sign-up, which may not be this
    // person's: have them choose one now. The email stays either way, to prefill the next form.
    toast.success(resumed ? t.verifiedChoosePassword : t.verifiedLogin);
    await navigate({
      to: resumed ? '/forgot-password' : '/login',
      replace: true,
    });
  };

  return (
    <AuthLayout title={t.verifyT}>
      <span className="bg-secondary flex size-13 items-center justify-center rounded-2xl">
        <Mail aria-hidden className="size-6" />
      </span>
      <p className="text-muted-foreground break-words">
        {t.verifySub} <strong>{email}</strong>
      </p>
      <ConfirmSignUpForm email={email} onDone={onDone} />
      <Link
        to="/signup"
        className="text-primary flex min-h-11 items-center self-start text-sm font-semibold underline-offset-4 hover:underline"
      >
        {t.changeEmail}
      </Link>
    </AuthLayout>
  );
}
