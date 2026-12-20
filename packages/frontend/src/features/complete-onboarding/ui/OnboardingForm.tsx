// features/complete-onboarding/ui: the one-time first-login form, picking a skill level (the name
// was collected at sign-up). React Hook Form + zodResolver; the schema is rebuilt per language and
// memoized so the resolver isn't recreated every render.
import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { SkillLevelPicker } from '@/entities/user';
import { Button } from '@/shared/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/ui/form';
import { useT } from '@/shared/i18n';
import { useCompleteOnboarding } from '../api/use-complete-onboarding';
import {
  makeOnboardingSchema,
  type OnboardingFormValues,
} from '../model/schema';

export function OnboardingForm() {
  const t = useT();
  const navigate = useNavigate();
  const { mutate, isPending } = useCompleteOnboarding();
  const schema = useMemo(() => makeOnboardingSchema(t), [t]);

  const form = useForm<OnboardingFormValues>({
    resolver: zodResolver(schema),
    // No level is pre-selected: it is a deliberate choice.
    defaultValues: { skillLevel: undefined },
  });

  const onSubmit = (values: OnboardingFormValues) => {
    mutate(values, {
      // replace: /onboarding is a one-time stopover; "back" shouldn't return to it.
      onSuccess: () => navigate({ to: '/', replace: true }),
    });
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex flex-col gap-6"
        noValidate
      >
        <FormField
          control={form.control}
          name="skillLevel"
          render={({ field, fieldState }) => (
            <FormItem>
              <FormLabel>{t.levelPick}</FormLabel>
              <FormDescription>{t.levelHint}</FormDescription>
              <FormControl>
                <SkillLevelPicker
                  value={field.value}
                  onChange={field.onChange}
                  aria-invalid={fieldState.invalid}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <Button type="submit" size="lg" className="h-12" disabled={isPending}>
          {t.continueBtn}
          <ArrowRight />
        </Button>
      </form>
    </Form>
  );
}
