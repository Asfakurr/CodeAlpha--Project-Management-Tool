import { Bell } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useState } from "react";
import { apiFetch } from "../../lib/apiClient";
import { getNotificationMessage, getNotificationTitle } from "../../lib/notifications";
import { queryKeys } from "../../lib/queryKeys";
import type { Notification } from "@apm/contracts";

export function NotificationsMenu() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();

  const notificationsQuery = useQuery({
    queryKey: queryKeys.notifications.all,
    queryFn: async () => {
      const data = await apiFetch<{ notifications: Notification[] }>("/notifications");
      return data.notifications;
    },
  });

  const unreadCountQuery = useQuery({
    queryKey: queryKeys.notifications.unreadCount(),
    queryFn: async () => {
      const data = await apiFetch<{ unreadCount: number }>("/notifications/unread-count");
      return data.unreadCount;
    },
  });

  const markReadMutation = useMutation({
    mutationFn: (notificationId: string) =>
      apiFetch<{ notification: Notification }>(`/notifications/read`, {
        method: "POST",
        body: JSON.stringify({ notificationId }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ unreadCount: number }>(`/notifications/read/all`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all });
    },
  });

  const notifications = notificationsQuery.data ?? [];
  const unreadCount = unreadCountQuery.data ?? 0;

  const renderPanel = (): ReactNode => {
    if (!open) {
      return null;
    }

    return (
      <div
        data-testid="notifications-panel"
        className="absolute right-0 z-40 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-lg"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
          <button
            type="button"
            onClick={() => markAllReadMutation.mutate()}
            disabled={markAllReadMutation.isPending || unreadCount === 0}
            className="text-xs font-medium text-slate-700 underline hover:text-slate-900 disabled:opacity-50"
          >
            Mark all read
          </button>
        </div>

        {notifications.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500" data-testid="notifications-empty">
            No notifications yet
          </p>
        ) : (
          <ul className="mt-2 max-h-80 space-y-2 overflow-y-auto" data-testid="notifications-list">
            {notifications.map((notification) => {
              const isUnread = !notification.readAt;
              return (
                <li
                  key={notification.id}
                  data-testid={`notification-item-${notification.id}`}
                  className={`rounded-lg border p-2 ${
                    isUnread ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-slate-900">
                        {getNotificationTitle(notification.type)}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {getNotificationMessage(notification.type)}
                      </p>
                    </div>
                    {isUnread && (
                      <span
                        className="mt-1 h-2 w-2 shrink-0 rounded-full bg-slate-900"
                        aria-label="Unread notification"
                      />
                    )}
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-500">{notification.type}</span>
                    {isUnread && (
                      <button
                        type="button"
                        onClick={() => markReadMutation.mutate(notification.id)}
                        disabled={markReadMutation.isPending}
                        className="text-[10px] font-medium text-slate-700 underline hover:text-slate-900 disabled:opacity-50"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Notifications"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid="notifications-button"
        onClick={() => setOpen((prev) => !prev)}
        className="relative inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-100"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            data-testid="notifications-unread-badge"
            className="absolute -top-1.5 -right-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white"
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>
      {open ? renderPanel() : null}
    </div>
  );
}
