import { useLocation, useNavigate } from '@tanstack/react-router';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { useAuthPromptStore } from '@/shared/lib';
import { Button } from '@/shared/ui/button';
import { useT } from '@/shared/i18n';

// Mounted once, by the root route -- it's always in the tree, just hidden until something opens
// it. Lets shared/api's query-client ask for a sign-in from a plain function (through
// shared/lib's store), while the buttons here lead to the sign-in pages.
export function AuthPromptModal() {
  const t = useT();
  const navigate = useNavigate();
  const isOpen = useAuthPromptStore((state) => state.isOpen);
  const close = useAuthPromptStore((state) => state.close);
  const wantedPage = useAuthPromptStore((state) => state.redirect);
  const currentPage = useLocation({ select: (location) => location.href });
  // The page the visitor was after, else the one they are on (a 401 while using it).
  const redirect = wantedPage ?? currentPage;

  return (
    <AlertDialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t.authPromptTitle}</AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={close}>{t.cancelL}</AlertDialogCancel>
          <Button
            variant="outline"
            onClick={() => {
              close();
              void navigate({ to: '/signup' });
            }}
          >
            {t.signupBtn}
          </Button>
          <AlertDialogAction
            onClick={() => {
              close();
              void navigate({
                to: '/login',
                search: { redirect: redirect === '/' ? undefined : redirect },
              });
            }}
          >
            {t.loginT}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
