import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { NotificationListResponse } from '@shuttle-connect/types';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { notificationKeys, useNotifications } from '@/entities/notification';
import { apiRequest } from '@/shared/api';
import { useMarkNotificationsRead } from './use-mark-notifications-read';

vi.mock('@/shared/api', () => ({ apiRequest: vi.fn() }));

const OLD = '2026-01-01T00:00:00.000Z';
const NEW = '2026-01-02T00:00:00.000Z';

it('keeps the new read time when an older list request answers after the save', async () => {
  let answerOldList = () => {};
  let serverReadAt = OLD;
  let listCalls = 0;
  vi.mocked(apiRequest).mockImplementation((path: string) => {
    if (path.endsWith('/read')) {
      serverReadAt = NEW;
      return Promise.resolve({ lastReadAt: NEW });
    }
    listCalls += 1;
    const response = { items: [], lastReadAt: serverReadAt };
    if (listCalls > 1) return Promise.resolve(response);
    // The first request reads the old value and is held back until after the save.
    return new Promise((resolve) => {
      answerOldList = () => resolve(response);
    });
  });

  const queryClient = new QueryClient();
  // What the bell already holds when the page opens.
  queryClient.setQueryData(notificationKeys.list(), {
    items: [],
    lastReadAt: OLD,
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => ({
      list: useNotifications(true),
      markRead: useMarkNotificationsRead(),
    }),
    { wrapper },
  );
  await waitFor(() => expect(listCalls).toBe(1));

  act(() => result.current.markRead.mutate());
  await waitFor(() => expect(result.current.markRead.isSuccess).toBe(true));
  act(() => answerOldList());
  // Let every request finish being processed before looking at the result.
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(queryClient.isFetching()).toBe(0);

  expect(
    queryClient.getQueryData<NotificationListResponse>(notificationKeys.list())
      ?.lastReadAt,
  ).toBe(NEW);
  expect(listCalls).toBe(2);
});
