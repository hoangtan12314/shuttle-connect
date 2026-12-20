// Two steps on one page: ask for a code, then spend it on a new password. The email stays in state,
// so it never appears in the URL.
import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { confirmResetPassword } from 'aws-amplify/auth';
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
import { Input } from '@/shared/ui/input';
import { CodeInput } from '@/shared/ui/code-input';
import { PasswordInput } from '@/shared/ui/password-input';
import { PasswordChecklist } from '@/shared/ui/password-checklist';
import { FormAlert } from '@/shared/ui/form-alert';
import { SubmitButton } from '@/shared/ui/submit-button';
import {
  authErrorKey,
  codeField,
  emailField,
  newPasswordField,
  useCountdown,
} from '@/shared/lib';
import { useT } from '@/shared/i18n';
import { requestResetCode } from '../model/request-code';

type ErrorKey = ReturnType<typeof authErrorKey> | null;
const RESEND_SECONDS = 45;

export function ResetPasswordForm({
  defaultEmail = '',
  onDone,
}: {
  defaultEmail?: string;
  onDone: (email: string) => void;
}) {
  const [email, setEmail] = useState<string | null>(null);
  return email === null ? (
    <RequestStep defaultEmail={defaultEmail} onSent={setEmail} />
  ) : (
    <NewPasswordStep
      email={email}
      onBack={() => setEmail(null)}
      onDone={() => onDone(email)}
    />
  );
}

function RequestStep({
  defaultEmail,
  onSent,
}: {
  defaultEmail: string;
  onSent: (email: string) => void;
}) {
  const t = useT();
  const schema = useMemo(() => z.object({ email: emailField(t) }), [t]);
  const [errorKey, setErrorKey] = useState<ErrorKey>(null);
  const form = useForm<{ email: string }>({
    resolver: zodResolver(schema),
    defaultValues: { email: defaultEmail },
  });

  const onSubmit = async ({ email }: { email: string }) => {
    setErrorKey(null);
    try {
      await requestResetCode(email);
      onSent(email);
    } catch (error) {
      // InvalidParameter here means the account never verified its email.
      setErrorKey(authErrorKey(error));
    }
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex flex-col gap-4"
        noValidate
      >
        <p className="text-muted-foreground">{t.forgotSub}</p>
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t.emailL}</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  type="email"
                  autoComplete="email"
                  className="h-12 rounded-xl"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormAlert message={errorKey && t[errorKey]} />
        <SubmitButton pending={form.formState.isSubmitting}>
          {t.sendCode}
        </SubmitButton>
      </form>
    </Form>
  );
}

function NewPasswordStep({
  email,
  onBack,
  onDone,
}: {
  email: string;
  onBack: () => void;
  onDone: () => void;
}) {
  const t = useT();
  const schema = useMemo(
    () => z.object({ code: codeField(t), password: newPasswordField(t) }),
    [t],
  );
  const [errorKey, setErrorKey] = useState<ErrorKey>(null);
  const { secondsLeft, restart } = useCountdown(RESEND_SECONDS);
  const form = useForm<{ code: string; password: string }>({
    resolver: zodResolver(schema),
    defaultValues: { code: '', password: '' },
  });
  const password = useWatch({ control: form.control, name: 'password' });

  const onSubmit = async (values: { code: string; password: string }) => {
    setErrorKey(null);
    try {
      await confirmResetPassword({
        username: email,
        confirmationCode: values.code,
        newPassword: values.password,
      });
      onDone();
    } catch (error) {
      setErrorKey(authErrorKey(error));
    }
  };

  const resend = async () => {
    setErrorKey(null);
    try {
      await requestResetCode(email);
      restart();
      toast.success(t.codeSent);
    } catch (error) {
      setErrorKey(authErrorKey(error));
    }
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex flex-col gap-4"
        noValidate
      >
        <p className="text-muted-foreground break-words">
          {t.resetSentSub} <strong>{email}</strong>
        </p>
        <FormField
          control={form.control}
          name="code"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t.codeAria}</FormLabel>
              <FormControl>
                <CodeInput {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t.newPwL}</FormLabel>
              <FormControl>
                <PasswordInput
                  {...field}
                  autoComplete="new-password"
                  className="h-12 rounded-xl"
                />
              </FormControl>
              <PasswordChecklist password={password} />
              <FormMessage />
            </FormItem>
          )}
        />
        <FormAlert message={errorKey && t[errorKey]} />
        <SubmitButton pending={form.formState.isSubmitting}>
          {t.resetBtn}
        </SubmitButton>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            className="h-11 rounded-xl"
            disabled={secondsLeft > 0}
            onClick={resend}
          >
            {secondsLeft > 0
              ? `${t.resendIn} 0:${String(secondsLeft).padStart(2, '0')}`
              : t.resendCode}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-11 rounded-xl"
            onClick={onBack}
          >
            {t.changeEmail}
          </Button>
        </div>
      </form>
    </Form>
  );
}
