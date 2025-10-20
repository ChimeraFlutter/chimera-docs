import { Notification } from "../ui/notification";

export interface Notifications {
  notifier: Notification;
  notify: (message: string) => void;
}

export function setupNotifications(): Notifications {
  const notifier = new Notification();
  const notify = (message: string) => notifier.show(message);
  return { notifier, notify };
}
