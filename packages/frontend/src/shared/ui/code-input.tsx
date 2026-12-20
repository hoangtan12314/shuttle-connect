import type { ComponentProps } from 'react';
import { cn } from 'cn';
import { CODE_LENGTH } from '@/shared/lib';

/** Six boxes drawn over ONE real input, so paste, password-manager/SMS autofill and screen readers
 *  all see an ordinary field. */
export function CodeInput({
  value,
  onChange,
  ...props
}: Omit<ComponentProps<'input'>, 'value' | 'onChange'> & {
  value: string;
  onChange: (value: string) => void;
}) {
  const invalid = props['aria-invalid'] === true;
  return (
    <div className="group relative grid grid-cols-6 gap-2">
      {Array.from({ length: CODE_LENGTH }, (_, i) => (
        <span
          key={i}
          aria-hidden
          className={cn(
            'bg-card flex h-14 items-center justify-center rounded-xl border-2 text-2xl font-extrabold',
            invalid && 'border-destructive',
            // The box the next digit lands in.
            i === Math.min(value.length, CODE_LENGTH - 1) &&
              'group-focus-within:border-ring group-focus-within:ring-ring/50 group-focus-within:ring-[3px]',
          )}
        >
          {value[i]}
        </span>
      ))}
      <input
        {...props}
        value={value}
        // Non-digits are dropped, so a pasted "123 456" still fits.
        onChange={(event) =>
          onChange(event.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))
        }
        inputMode="numeric"
        autoComplete="one-time-code"
        className="absolute inset-0 size-full cursor-text text-base opacity-0"
      />
    </div>
  );
}
