import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from '@tanstack/react-router';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/ui/form';
import { Input } from '@/shared/ui/input';
import { PasswordInput } from '@/shared/ui/password-input';
import { FormAlert } from '@/shared/ui/form-alert';
import { SubmitButton } from '@/shared/ui/submit-button';
import { authErrorKey } from '@/shared/lib';
import { useT } from '@/shared/i18n';
import { makeSignInSchema, type SignInValues } from '../model/schema';
import { submitSignIn, type SignInOutcome } from '../model/submit-sign-in';

export function SignInForm({
  defaultEmail = '',
  onDone,
}: {
  defaultEmail?: string;
  onDone: (outcome: SignInOutcome, email: string) => Promise<void> | void;
}) {
  const t = useT();
  const schema = useMemo(() => makeSignInSchema(t), [t]);
  const [errorKey, setErrorKey] = useState<ReturnType<
    typeof authErrorKey
  > | null>(null);
  const form = useForm<SignInValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: defaultEmail, password: '' },
  });

  const onSubmit = async (values: SignInValues) => {
    setErrorKey(null);
    try {
      await onDone(await submitSignIn(values), values.email);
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
        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t.pw}</FormLabel>
              <FormControl>
                <PasswordInput
                  {...field}
                  autoComplete="current-password"
                  className="h-12 rounded-xl"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Link
          to="/forgot-password"
          className="text-primary -mt-1 flex min-h-11 items-center self-start text-sm font-semibold underline-offset-4 hover:underline"
        >
          {t.forgot}
        </Link>
        <FormAlert message={errorKey && t[errorKey]} />
        <SubmitButton pending={form.formState.isSubmitting}>
          {t.loginT}
        </SubmitButton>
      </form>
    </Form>
  );
}
