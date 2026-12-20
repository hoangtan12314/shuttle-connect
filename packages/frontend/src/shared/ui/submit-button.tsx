import { ArrowRight, LoaderCircle } from 'lucide-react';
import { Button } from '@/shared/ui/button';

/** Stays enabled until the request is in flight, so pressing it shows what is missing. */
export function SubmitButton({
  pending,
  children,
}: {
  pending: boolean;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="submit"
      size="lg"
      className="h-13 justify-between rounded-xl text-base"
      disabled={pending}
      aria-busy={pending}
    >
      {children}
      {pending ? <LoaderCircle className="animate-spin" /> : <ArrowRight />}
    </Button>
  );
}
