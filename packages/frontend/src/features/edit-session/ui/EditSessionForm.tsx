// features/edit-session/ui: the host's edit form. Everything on the session can change except
// while it's inside the schedule lock (SCHEDULE_LOCK_HOURS before the start): then court and time
// are shown but disabled, and the rest stays editable. Changing the time or court is a
// "reschedule" -- the server copies it to every join request through a stream fan-out and notifies
// the affected players. Cover photo is passed in as `coverField` by the page (a feature can't
// import another feature), and uploads on its own, immediately.
import { useMemo, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { ArrowRight, Lock, Users } from 'lucide-react';
import {
  MAX_SLOTS_PER_SESSION,
  SCHEDULE_LOCK_HOURS,
  ShuttleType,
  type SessionItemResponse,
  type UpdateSessionInput,
} from '@shuttle-connect/types';
import { SkillLevelPicker } from '@/entities/user';
import { CourtOption, useCourts } from '@/entities/court';
import { toDateTimeLocalValue } from '@/entities/session';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui/select';
import { Button } from '@/shared/ui/button';
import { FormSection } from '@/shared/ui/form-section';
import { Input } from '@/shared/ui/input';
import { PriceInput } from '@/shared/ui/price-input';
import { Stepper } from '@/shared/ui/stepper';
import { StickyBar } from '@/shared/ui/sticky-bar';
import { Textarea } from '@/shared/ui/textarea';
import {
  areaNames,
  shuttleTypeNames,
  useLanguageStore,
  useT,
} from '@/shared/i18n';
import { areasForCity } from '@/shared/lib';
import { useUpdateSession } from '../api/use-update-session';
import {
  makeEditSessionSchema,
  type EditSessionFormValues,
} from '../model/schema';

// Standalone, not inlined in the component body -- Date.now() called directly during render trips
// the React Compiler's purity rule (same pattern as ManageSessionPage's hasStarted).
function isScheduleLocked(startTime: string): boolean {
  return (
    new Date(startTime).getTime() - Date.now() <=
    SCHEDULE_LOCK_HOURS * 60 * 60 * 1000
  );
}

function toFormValues(session: SessionItemResponse): EditSessionFormValues {
  return {
    area: session.court.district,
    courtId: session.court.id,
    startTime: toDateTimeLocalValue(new Date(session.startTime)),
    endTime: toDateTimeLocalValue(new Date(session.endTime)),
    slotsTotal: session.slotsTotal,
    minSkillLevel: session.minSkillLevel,
    priceMale: session.priceMale,
    priceFemale: session.priceFemale,
    shuttleType: session.shuttleType as ShuttleType,
    description: session.description,
  };
}

// Only what actually changed goes over the wire, so an untouched field can't overwrite a value
// someone else (a concurrent edit) just set. Times are compared as the form's own strings (the
// datetime-local value has no seconds, the session's ISO does), against what the form opened with.
function changesFrom(
  values: EditSessionFormValues,
  session: SessionItemResponse,
  opened: EditSessionFormValues,
): UpdateSessionInput {
  const changes: UpdateSessionInput = {};
  if (values.courtId !== session.court.id) changes.courtId = values.courtId;
  if (values.startTime !== opened.startTime)
    changes.startTime = new Date(values.startTime).toISOString();
  if (values.endTime !== opened.endTime)
    changes.endTime = new Date(values.endTime).toISOString();
  if (values.slotsTotal !== session.slotsTotal)
    changes.slotsTotal = values.slotsTotal;
  if (values.priceMale !== session.priceMale)
    changes.priceMale = values.priceMale;
  if (values.priceFemale !== session.priceFemale)
    changes.priceFemale = values.priceFemale;
  if (values.shuttleType !== session.shuttleType)
    changes.shuttleType = values.shuttleType;
  if (values.minSkillLevel !== session.minSkillLevel)
    changes.minSkillLevel = values.minSkillLevel;
  if (values.description !== session.description)
    changes.description = values.description;
  return changes;
}

export function EditSessionForm({
  session,
  coverField,
}: {
  session: SessionItemResponse;
  coverField?: ReactNode;
}) {
  const t = useT();
  const language = useLanguageStore((state) => state.language);
  const navigate = useNavigate();
  const { mutate, isPending } = useUpdateSession();

  const filledSlots = session.slotsTotal - session.slotsRemaining;
  const opened = toFormValues(session);
  const locked = isScheduleLocked(session.startTime);
  const schema = useMemo(
    () => makeEditSessionSchema(filledSlots, t, opened.startTime),
    [filledSlots, t, opened.startTime],
  );

  const form = useForm<EditSessionFormValues>({
    resolver: zodResolver(schema),
    // useForm reads defaultValues only on the first render.
    defaultValues: opened,
  });

  const slotsTotal = useWatch({ control: form.control, name: 'slotsTotal' });
  const area = useWatch({ control: form.control, name: 'area' });
  const openSlots = slotsTotal - filledSlots;
  const { data: courts, isLoading: isCourtsLoading } = useCourts(
    session.court.city,
    area,
  );

  const onSubmit = (values: EditSessionFormValues) => {
    mutate(
      {
        sessionId: session.id,
        changes: changesFrom(values, session, opened),
      },
      {
        onSuccess: () => {
          toast.success(t.changesSaved);
          navigate({
            to: '/sessions/$sessionId/manage',
            params: { sessionId: session.id },
          });
        },
      },
    );
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex flex-col gap-8"
        noValidate
      >
        {coverField}

        {locked && (
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <Lock className="size-3.5 flex-none" />
            {t.scheduleLockNoteLead} {SCHEDULE_LOCK_HOURS}{' '}
            {t.scheduleLockNoteTrail}
          </p>
        )}

        <FormSection index={1} title={t.sec1}>
          <FormField
            control={form.control}
            name="area"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t.areaLabel}</FormLabel>
                <Select
                  value={field.value}
                  disabled={locked}
                  onValueChange={(value) => {
                    field.onChange(value);
                    form.setValue('courtId', '', { shouldDirty: true });
                  }}
                >
                  <FormControl>
                    <SelectTrigger className="h-12 w-full">
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {areasForCity(session.court.city).map((a) => (
                      <SelectItem key={a} value={a}>
                        {areaNames[a][language]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="courtId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t.courtL}</FormLabel>
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                  disabled={locked || isCourtsLoading || !courts?.length}
                >
                  <FormControl>
                    <SelectTrigger className="h-12 w-full">
                      <SelectValue
                        placeholder={isCourtsLoading ? '...' : undefined}
                      />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {courts?.map((court) => (
                      <CourtOption key={court.id} court={court} />
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </FormSection>

        <FormSection index={2} title={t.sec2}>
          {/* One column on phones, same reason as the create form. */}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="startTime"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t.start}</FormLabel>
                  <FormControl>
                    <Input
                      type="datetime-local"
                      className="h-12 text-base font-extrabold"
                      disabled={locked}
                      {...field}
                      onChange={(e) => {
                        // Moving the start keeps the session's length: shift the end by the same
                        // amount (read before field.onChange, while the old start is still set).
                        const prevStart = new Date(
                          form.getValues('startTime'),
                        ).getTime();
                        const prevEnd = new Date(
                          form.getValues('endTime'),
                        ).getTime();
                        const nextStart = new Date(e.target.value).getTime();
                        field.onChange(e);
                        if (
                          !Number.isNaN(prevStart) &&
                          !Number.isNaN(prevEnd) &&
                          !Number.isNaN(nextStart)
                        ) {
                          form.setValue(
                            'endTime',
                            toDateTimeLocalValue(
                              new Date(nextStart + (prevEnd - prevStart)),
                            ),
                            {
                              shouldDirty: true,
                              shouldValidate: form.formState.isSubmitted,
                            },
                          );
                        }
                      }}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="endTime"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t.end}</FormLabel>
                  <FormControl>
                    <Input
                      type="datetime-local"
                      className="h-12 text-base font-extrabold"
                      disabled={locked}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </FormSection>

        <FormSection index={3} title={t.sec3}>
          <FormField
            control={form.control}
            name="slotsTotal"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t.totL}</FormLabel>
                <Stepper
                  value={field.value}
                  min={Math.max(1, filledSlots)}
                  max={MAX_SLOTS_PER_SESSION}
                  decrementLabel={`${t.totL} −`}
                  incrementLabel={`${t.totL} +`}
                  onChange={field.onChange}
                />
                <FormMessage />
              </FormItem>
            )}
          />

          <p className="bg-card flex items-center gap-2 rounded-xl border px-3.5 py-3 text-sm font-extrabold">
            <Users className="text-accent size-5" />
            {filledSlots} {t.filledShort} · {openSlots} {t.openSlotsForPlayers}
          </p>

          <FormField
            control={form.control}
            name="minSkillLevel"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t.minL}</FormLabel>
                <FormControl>
                  <SkillLevelPicker
                    value={field.value}
                    onChange={field.onChange}
                  />
                </FormControl>
                <p className="text-muted-foreground text-sm">
                  {t.levelWarnHint}
                </p>
                <FormMessage />
              </FormItem>
            )}
          />
        </FormSection>

        <FormSection index={4} title={t.sec4}>
          <div className="grid grid-cols-2 gap-4">
            {(['priceMale', 'priceFemale'] as const).map((name) => (
              <FormField
                key={name}
                control={form.control}
                name={name}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      {name === 'priceMale' ? t.priceM : t.priceF}
                    </FormLabel>
                    <FormControl>
                      <PriceInput
                        name={field.name}
                        value={Number.isNaN(field.value) ? '' : field.value}
                        onBlur={field.onBlur}
                        ref={field.ref}
                        onChange={(e) => field.onChange(e.target.valueAsNumber)}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ))}
          </div>
          <p className="text-muted-foreground -mt-2 text-sm">{t.priceHint}</p>

          <FormField
            control={form.control}
            name="shuttleType"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t.shuttleL}</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger className="h-12 w-full">
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {Object.values(ShuttleType).map((shuttle) => (
                      <SelectItem key={shuttle} value={shuttle}>
                        {shuttleTypeNames[shuttle]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </FormSection>

        <FormSection index={5} title={t.sec5}>
          <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Textarea placeholder={t.descPh} {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </FormSection>

        <StickyBar>
          <Button
            type="submit"
            size="lg"
            disabled={isPending || !form.formState.isDirty}
            className="min-h-12 justify-between"
          >
            {isPending ? '...' : t.saveChangesBtn}
            <ArrowRight />
          </Button>
        </StickyBar>
      </form>
    </Form>
  );
}
