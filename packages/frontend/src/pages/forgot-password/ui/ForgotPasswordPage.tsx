import { Link, Navigate, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { useAuthUser } from '@/features/auth';
import { ResetPasswordForm } from '@/features/reset-password';
import { AuthLayout } from '@/widgets/auth-layout';
import { usePendingEmailStore } from '@/shared/lib';
import { useT } from '@/shared/i18n';

export function ForgotPasswordPage() {
  const t = useT();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuthUser();
  const pendingEmail = usePendingEmailStore((state) => state.email);
  const setPendingEmail = usePendingEmailStore((state) => state.setEmail);

  if (isAuthenticated) return <Navigate to="/" replace />;

  return (
    <AuthLayout title={t.forgotT}>
      <ResetPasswordForm
        defaultEmail={pendingEmail ?? ''}
        onDone={(email) => {
          setPendingEmail(email);
          toast.success(t.resetDone);
          void navigate({ to: '/login', replace: true });
        }}
      />
      <Link
        to="/login"
        className="text-primary flex min-h-11 items-center self-start text-sm font-semibold underline-offset-4 hover:underline"
      >
        {t.backToLogin}
      </Link>
    </AuthLayout>
  );
}
