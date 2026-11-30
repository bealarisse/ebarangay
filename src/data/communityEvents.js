export const EVENT_TIME_ZONE = 'Asia/Manila';

export const INITIAL_COMMUNITY_EVENTS = [];

export const EVENT_REMINDER_OPTIONS = [
  { id: 'day-before', label: '1 day before', offsetMinutes: 24 * 60 },
  { id: 'event-day', label: 'On event day', offsetMinutes: 0 },
  { id: 'hour-before', label: '1 hour before', offsetMinutes: 60 },
];

export const RESIDENT_NOTIFICATION_DEFAULTS = {
  eventRemindersEnabled: false,
};
