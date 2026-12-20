import { Link } from '@tanstack/react-router';
import { Button } from '@/shared/ui/button';
import { useT } from '@/shared/i18n';

export function LoginButton({ className }: { className?: string }) {
  const t = useT();
  return (
    <Button asChild className={className}>
      {/* `redirect` brings them back to the page they pressed this on. */}
      <Link
        to="/login"
        search={{ redirect: window.location.pathname + window.location.search }}
      >
        {t.loginT}
      </Link>
    </Button>
  );
}
