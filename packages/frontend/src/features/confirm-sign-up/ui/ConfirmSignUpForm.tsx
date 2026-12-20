import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { autoSignIn, confirmSignUp, resendSignUpCode } from 'aws-amplify/auth';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/ui/form';
import { Button } from '@/shared/ui/button';
import { CodeInput } from '@/shared/ui/code-input';
import { FormAlert } from '@/shared/ui/form-alert';
import { SubmitButton } from '@/shared/ui/submit-button';
import {
  authErrorKey,
  authErrorName,
  codeField,
  useCountdown,
} from '@/shared/lib';
import { useT } from '@/shared/i18n';

export type ConfirmOutcome = 'signed-in' | 'confirmed';

const RESEND_SECONDS = 45;

/** Finishes sign-up. `signed-in` when Amplify still remembers the sign-up from this page load;
 *  otherwise `confirmed`, and they log in. */
async function submitCode(
  email: string,
  code: string,
): Promise<ConfirmOutcome> {
  try {
    const { nextStep } = await confirmSignUp({
      username: email,
      confirmationCode: code,
    });
    if (nextStep.signUpStep !== 'COMPLETE_AUTO_SIGN_IN') return 'confirmed';
  } catch (error) {
    // "Cannot be confirmed. Current status is CONFIRMED": already done, e.g. in another tab.
    if (
      error instanceof Error &&
      authErrorName(error) === 'NotAuthorizedException' &&
      /confirmed/i.test(error.message)
    ) {
      return 'confirmed';
    }
    throw error;
  }
  try {
    return (await autoSignIn()).isSignedIn ? 'signed-in' : 'confirmed';
  } catch {
    return 'confirmed'; // the email IS verified; only the shortcut failed
  }
}

export function ConfirmSignUpForm({
  email,
  onDone,
}: {
  email: string;
  onDone: (outcome: ConfirmOutcome) => Promise<void> | void;
}) {
  const t = useT();
  const schema = useMemo(() => z.object({ code: codeField(t) }), [t]);
  const [errorKey, setErrorKey] = useState<ReturnType<
    typeof authErrorKey
  > | null>(null);
  const [isResending, setResending] = useState(false);
  const { secondsLeft, restart } = useCountdown(RESEND_SECONDS);
  const form = useForm<{ code: string }>({
    resolver: zodResolver(schema),
    defaultValues: { code: '' },
  });

  const onSubmit = async ({ code }: { code: string }) => {
    setErrorKey(null);
    try {
      await onDone(await submitCode(email, code));
    } catch (error) {
      setErrorKey(authErrorKey(error));
    }
  };

  const resend = async () => {
    setErrorKey(null);
    setResending(true);
    try {
      await resendSignUpCode({ username: email });
      form.reset({ code: '' });
      restart();
      toast.success(t.codeSent);
    } catch (error) {
      setErrorKey(authErrorKey(error));
    } finally {
      setResending(false);
    }
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex flex-col gap-4"
        noValidate
      >
        <FormField
          control={form.control}
          name="code"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="sr-only">{t.codeAria}</FormLabel>
              <FormControl>
                <CodeInput {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormAlert message={errorKey && t[errorKey]} />
        <SubmitButton pending={form.formState.isSubmitting}>
          {t.verifyBtn}
        </SubmitButton>
        <Button
          type="button"
          variant="secondary"
          className="h-11 self-start rounded-xl"
          disabled={secondsLeft > 0 || isResending}
          onClick={resend}
        >
          {secondsLeft > 0
            ? `${t.resendIn} 0:${String(secondsLeft).padStart(2, '0')}`
            : t.resendCode}
        </Button>
      </form>
    </Form>
  );
}
