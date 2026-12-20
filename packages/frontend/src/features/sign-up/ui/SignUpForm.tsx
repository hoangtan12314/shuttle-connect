import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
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
import { PasswordChecklist } from '@/shared/ui/password-checklist';
import { FormAlert } from '@/shared/ui/form-alert';
import { SubmitButton } from '@/shared/ui/submit-button';
import { authErrorKey } from '@/shared/lib';
import { useT } from '@/shared/i18n';
import { makeSignUpSchema, type SignUpValues } from '../model/schema';
import { submitSignUp, type SignUpOutcome } from '../model/submit-sign-up';

export function SignUpForm({
  onDone,
}: {
  onDone: (outcome: SignUpOutcome, email: string) => void;
}) {
  const t = useT();
  const schema = useMemo(() => makeSignUpSchema(t), [t]);
  const [errorKey, setErrorKey] = useState<ReturnType<
    typeof authErrorKey
  > | null>(null);
  const form = useForm<SignUpValues>({
    resolver: zodResolver(schema),
    defaultValues: { fullName: '', email: '', password: '' },
  });
  const password = useWatch({ control: form.control, name: 'password' });

  const onSubmit = async (values: SignUpValues) => {
    setErrorKey(null);
    try {
      onDone(await submitSignUp(values), values.email);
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
          name="fullName"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t.fullName}</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  autoComplete="name"
                  className="h-12 rounded-xl"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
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
          {t.signupBtn}
        </SubmitButton>
      </form>
    </Form>
  );
}
