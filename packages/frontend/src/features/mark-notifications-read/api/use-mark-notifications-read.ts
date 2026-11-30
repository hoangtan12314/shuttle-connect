import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { NotificationListResponse } from '@shuttle-connect/types';
import { apiRequest } from '@/shared/api';
import { notificationKeys } from '@/entities/notification';

export function useMarkNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest<{ lastReadAt: string }>('/users/me/notifications/read', {
        method: 'PATCH',
      }),
    onSuccess: async ({ lastReadAt }) => {
      // Opening the page also refetches the list. If that request left before this save and
      // answers after it, its old watermark would bring the bell badge back -- so discard it.
      await queryClient.cancelQueries({ queryKey: notificationKeys.list() });
      // Clears the badge now, without waiting for the refetch.
      queryClient.setQueryData<NotificationListResponse>(
        notificationKeys.list(),
        (old) => (old ? { ...old, lastReadAt } : old),
      );
      // The discarded request may have been carrying new notifications: ask again.
      await queryClient.invalidateQueries({
        queryKey: notificationKeys.list(),
      });
    },
  });
}
