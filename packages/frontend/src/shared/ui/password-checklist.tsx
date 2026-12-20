import { Check, Circle } from 'lucide-react';
import { cn } from 'cn';
import { PASSWORD_RULES } from '@/shared/lib';
import { useT } from '@/shared/i18n';

/** The password rules, ticking off as the user types. */
export function PasswordChecklist({ password }: { password: string }) {
  const t = useT();
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password);
        return (
          <li
            key={rule.label}
            className={cn(
              'flex items-center gap-1.5 text-sm',
              met ? 'text-foreground font-semibold' : 'text-muted-foreground',
            )}
          >
            {met ? (
              <Check aria-hidden className="text-success size-4 shrink-0" />
            ) : (
              <Circle aria-hidden className="size-4 shrink-0 scale-50" />
            )}
            {t[rule.label]}
            <span className="sr-only">{met ? t.ruleMet : t.ruleUnmet}</span>
          </li>
        );
      })}
    </ul>
  );
}
