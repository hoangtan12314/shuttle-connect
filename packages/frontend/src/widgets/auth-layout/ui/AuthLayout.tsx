// widgets/auth-layout: the frame around the sign-in screens, from the design prototype -- a blue
// poster beside the form on desktop. On phones the poster sits above the login form; the other
// screens get a slim bar with a back link instead, so their fields start near the top.
import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { cn } from 'cn';
import { useLanguageStore, useT, type Language } from '@/shared/i18n';

const BRAND = 'ShuttleConnect';
const brandClass = 'text-sm font-extrabold tracking-wide uppercase';

function LanguageSwitch({ onPoster = false }: { onPoster?: boolean }) {
  const t = useT();
  const language = useLanguageStore((state) => state.language);
  const setLanguage = useLanguageStore((state) => state.setLanguage);
  return (
    <div
      role="group"
      aria-label={t.languageL}
      className={cn(
        'flex gap-1 rounded-xl p-1',
        onPoster ? 'bg-white/15' : 'bg-secondary',
      )}
    >
      {(['vi', 'en'] satisfies Language[]).map((option) => {
        const active = language === option;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => setLanguage(option)}
            className={cn(
              'focus-visible:ring-ring/50 min-h-9 min-w-11 cursor-pointer rounded-lg text-xs font-extrabold uppercase outline-none focus-visible:ring-[3px]',
              active && (onPoster ? 'text-primary bg-white' : 'bg-card shadow'),
            )}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}

function BackLink({ className }: { className?: string }) {
  const t = useT();
  return (
    <Link
      to="/"
      aria-label={t.backList}
      className={cn(
        'focus-visible:ring-ring/50 flex size-11 items-center justify-center rounded-xl outline-none focus-visible:ring-[3px]',
        className,
      )}
    >
      <ArrowLeft className="size-6" />
    </Link>
  );
}

function Headline({ className }: { className?: string }) {
  const t = useT();
  return (
    <>
      <p
        className={cn(
          'font-extrabold tracking-tight whitespace-pre-line',
          className,
        )}
      >
        {t.posterH}
      </p>
      <p className="max-w-md text-lg leading-snug font-semibold text-white/90 lg:text-xl">
        {t.posterS}
      </p>
    </>
  );
}

export function AuthLayout({
  title,
  posterOnMobile = false,
  children,
}: {
  title: string;
  posterOnMobile?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-background flex min-h-svh flex-col lg:flex-row">
      <aside className="bg-primary hidden flex-1 flex-col justify-between p-10 text-white lg:flex">
        <div className="flex items-center gap-2">
          <BackLink className="-ml-2.5" />
          <span className={brandClass}>{BRAND}</span>
        </div>
        <div className="flex flex-col gap-5">
          <Headline className="text-7xl leading-[0.95] xl:text-8xl" />
        </div>
        <div aria-hidden className="grid grid-cols-3 text-xl font-extrabold">
          <span>HCM</span>
          <span>HN</span>
          <span>DN</span>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {posterOnMobile ? (
          <div className="bg-primary flex flex-col gap-5 px-5 pt-2 pb-7 text-white lg:hidden">
            <div className="flex items-center gap-1">
              <BackLink className="-ml-2.5" />
              <span className={cn(brandClass, 'mr-auto')}>{BRAND}</span>
              <LanguageSwitch onPoster />
            </div>
            <Headline className="text-5xl leading-[0.95]" />
          </div>
        ) : (
          <div className="flex items-center gap-1 px-3 py-2 lg:hidden">
            <BackLink />
            <span className={cn(brandClass, 'mr-auto')}>{BRAND}</span>
            <LanguageSwitch />
          </div>
        )}
        <div className="hidden justify-end p-4 lg:flex">
          <LanguageSwitch />
        </div>
        <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-5 pt-6 pb-8 lg:my-auto">
          <h1 className="text-3xl font-extrabold">{title}</h1>
          {children}
        </main>
      </div>
    </div>
  );
}
