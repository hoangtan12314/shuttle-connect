import { Link, Navigate, useNavigate, useSearch } from '@tanstack/react-router';
import { refreshAuth, useAuthUser } from '@/features/auth';
import { SignInForm, type SignInOutcome } from '@/features/sign-in';
import { AuthLayout } from '@/widgets/auth-layout';
import { Button } from '@/shared/ui/button';
import { usePendingEmailStore } from '@/shared/lib';
import { useT } from '@/shared/i18n';

export function LoginPage() {
  // Already checked by the route's validateSearch.
  const { redirect = '/' } = useSearch({ from: '/login' });
  const t = useT();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuthUser();
  const pendingEmail = usePendingEmailStore((state) => state.email);
  const setPendingEmail = usePendingEmailStore((state) => state.setEmail);

  // Already signed in, including the moment a sign-in on this page takes effect.
  if (isAuthenticated) return <Navigate to={redirect} replace />;

  const onDone = async (outcome: SignInOutcome, email: string) => {
    if (outcome === 'signed-in') {
      setPendingEmail(null);
      await refreshAuth(); // the redirect above takes it from here
      return;
    }
    setPendingEmail(email);
    await navigate({
      to: outcome === 'needs-confirmation' ? '/verify' : '/forgot-password',
    });
  };

  return (
    <AuthLayout title={t.loginT} posterOnMobile>
      <SignInForm defaultEmail={pendingEmail ?? ''} onDone={onDone} />
      <p className="text-muted-foreground mt-2 text-sm">{t.noAcc}</p>
      <Button asChild variant="outline" className="h-12 rounded-xl">
        <Link to="/signup">{t.signupBtn}</Link>
      </Button>
    </AuthLayout>
  );
}
