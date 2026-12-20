// shared/ui: decoration and logo for the full-screen first-login onboarding page. Purely visual:
// no business knowledge, which is why it sits in shared/ rather than in the page.
import { cn } from 'cn';

const blob = 'absolute rounded-full';

/** Soft corner blobs, top-right and bottom-left. Sized down on phones so they never crowd the
 *  content. Place inside a `relative overflow-hidden` container. */
export function AuthBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <div
        className={cn(
          blob,
          'bg-primary-100/60 -top-28 -right-24 size-56 md:-top-40 md:-right-32 md:size-96',
        )}
      />
      <div
        className={cn(
          blob,
          'bg-accent-100/70 -bottom-32 -left-20 size-56 md:-bottom-40 md:-left-24 md:size-96',
        )}
      />
      <div
        className={cn(
          blob,
          'bg-accent-200/50 -bottom-14 -left-10 size-32 md:-bottom-16 md:size-56',
        )}
      />
    </div>
  );
}

/** The horizontal logo for these pages. The PNG has an opaque near-white background, not
 *  transparency: mix-blend-darken keeps the darker of logo vs. backdrop per pixel, so the artwork
 *  stays and the box takes on the color behind it (a transparent export would make this
 *  unnecessary -- debt D14). */
export function AuthLogo({ className }: { className?: string }) {
  return (
    <img
      src="/shuttle-connect-logo-horizontal.png"
      alt="Shuttle Connect"
      className={cn(
        'relative h-9 w-auto mix-blend-darken md:h-11 dark:mix-blend-normal',
        className,
      )}
    />
  );
}
