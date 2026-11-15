import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { EVENT_REMINDER_OPTIONS, EVENT_TIME_ZONE } from '../data/communityEvents';

const EVENT_REMINDER_CHANNEL = 'event-reminders';
const managedReminder = (notification) => notification.content.data?.eventReminder === true;
let scheduleQueue = Promise.resolve();

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function requestEventReminderPermission() {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(EVENT_REMINDER_CHANNEL, {
      name: 'Event reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || current.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return true;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted || requested.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

function wallClockToDate(dateString, timeString, timeZone) {
  const [year, month, day] = dateString.split('-').map(Number);
  const timeMatch = timeString.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  let hours = 9;
  let minutes = 0;
  if (timeMatch) {
    hours = Number(timeMatch[1]);
    minutes = Number(timeMatch[2]);
    const meridiem = timeMatch[3]?.toUpperCase();
    if (meridiem === 'PM' && hours < 12) hours += 12;
    if (meridiem === 'AM' && hours === 12) hours = 0;
  }

  const utcGuess = Date.UTC(year, month - 1, day, hours, minutes);
  const zone = timeZone || EVENT_TIME_ZONE;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(utcGuess));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const representedUtc = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), Number(values.hour), Number(values.minute));
  return new Date(utcGuess - (representedUtc - utcGuess));
}

function formatEventDate(dateString, timeZone) {
  const [year, month, day] = dateString.split('-').map(Number);
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: timeZone || EVENT_TIME_ZONE,
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

async function syncScheduledEventRemindersNow(events, residentEnabled) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled.filter(managedReminder).map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)));
  if (!residentEnabled) return;

  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && permission.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(EVENT_REMINDER_CHANNEL, {
      name: 'Event reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const now = Date.now();
  const scheduledKeys = new Set();

  for (const event of events) {
    if (event.status === 'Cancelled' || event.status === 'Archived' || !event.reminderSettings?.enabled) continue;
    const start = wallClockToDate(event.date, event.time, event.timeZone);
    for (const option of EVENT_REMINDER_OPTIONS) {
      if (!event.reminderSettings.schedules?.includes(option.id)) continue;
      const triggerDate = new Date(start.getTime() - option.offsetMinutes * 60_000);
      const key = `${event.id}:${option.id}`;
      if (triggerDate.getTime() <= now || scheduledKeys.has(key)) continue;
      scheduledKeys.add(key);
      const localDateLabel = formatEventDate(event.date, event.timeZone);
      await Notifications.scheduleNotificationAsync({
        content: {
          title: event.title,
          body: `Reminder: ${option.label}. ${localDateLabel}, ${event.time} at ${event.location}.`,
          data: { eventReminder: true, eventId: event.id, reminderId: option.id },
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: triggerDate,
          channelId: EVENT_REMINDER_CHANNEL,
        },
      });
    }
  }
}

export function syncScheduledEventReminders(events, residentEnabled) {
  scheduleQueue = scheduleQueue
    .catch(() => {})
    .then(() => syncScheduledEventRemindersNow(events, residentEnabled));
  return scheduleQueue;
}

export async function sendLocalEventChangeNotification(event, change) {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && permission.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(EVENT_REMINDER_CHANNEL, {
      name: 'Event reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const isCancelled = change === 'cancelled';
  await Notifications.scheduleNotificationAsync({
    content: {
      title: isCancelled ? 'Event cancelled' : 'Event updated',
      body: `${event.title} · ${formatEventDate(event.date, event.timeZone)}, ${event.time} at ${event.location}.`,
      data: { eventChange: change, eventId: event.id },
      sound: true,
    },
    trigger: null,
  });
}
