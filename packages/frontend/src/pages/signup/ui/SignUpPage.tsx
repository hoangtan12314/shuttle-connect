import { Link, Navigate, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { useAuthUser } from '@/features/auth';
import { SignUpForm, type SignUpOutcome } from '@/features/sign-up';
import { AuthLayout } from '@/widgets/auth-layout';
import { usePendingEmailStore } from '@/shared/lib';
import { useT } from '@/shared/i18n';

export function SignUpPage() {
  const t = useT();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuthUser();
  const setPendingEmail = usePendingEmailStore((state) => state.setEmail);

  if (isAuthenticated) return <Navigate to="/" replace />;

  const onDone = (outcome: SignUpOutcome, email: string) => {
    setPendingEmail(email, outcome === 'unfinished-account');
    if (outcome === 'unfinished-account') toast.info(t.unfinishedAccount);
    void navigate({ to: '/verify' });
  };

  return (
    <AuthLayout title={t.signupBtn}>
      <p className="text-muted-foreground">{t.signupSub}</p>
      <SignUpForm onDone={onDone} />
      <Link
        to="/login"
        className="text-primary flex min-h-11 items-center self-start text-sm font-semibold underline-offset-4 hover:underline"
      >
        {t.haveAcc}
      </Link>
    </AuthLayout>
  );
}
