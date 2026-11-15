export const EVENT_TIME_ZONE = 'Asia/Manila';

export const INITIAL_COMMUNITY_EVENTS = [
  {
    id: 'sample-health',
    date: '2026-11-21',
    time: '9:00 AM – 12:00 PM',
    category: 'Health Programs',
    title: 'Sample community health program',
    location: 'Sample location in Indang',
    description: 'Example calendar content for preview purposes. Confirm any real program details with your barangay office.',
    status: 'Active',
    timeZone: EVENT_TIME_ZONE,
    reminderSettings: { enabled: false, schedules: [] },
  },
  {
    id: 'sample-cleanup',
    date: '2026-11-28',
    time: '7:00 AM – 10:00 AM',
    category: 'Clean-up Drives',
    title: 'Sample neighborhood clean-up',
    location: 'Sample meeting point in Indang',
    description: 'Example calendar content only. This is not a confirmed barangay schedule.',
    status: 'Active',
    timeZone: EVENT_TIME_ZONE,
    reminderSettings: { enabled: false, schedules: [] },
  },
  {
    id: 'sample-meeting',
    date: '2026-12-05',
    time: '3:00 PM – 4:00 PM',
    category: 'Meetings',
    title: 'Sample community meeting',
    location: 'Sample venue in Indang',
    description: 'Example calendar content for preview purposes. Check with barangay staff for official meeting information.',
    status: 'Active',
    timeZone: EVENT_TIME_ZONE,
    reminderSettings: { enabled: false, schedules: [] },
  },
  {
    id: 'sample-community',
    date: '2026-12-12',
    time: '8:00 AM – 11:00 AM',
    category: 'Community Activities',
    title: 'Sample community activity',
    location: 'Sample venue in Indang',
    description: 'Example calendar content only. The activity and schedule are not confirmed.',
    status: 'Archived',
    timeZone: EVENT_TIME_ZONE,
    reminderSettings: { enabled: false, schedules: [] },
  },
  {
    id: 'sample-notice',
    date: '2026-12-18',
    time: 'All day',
    category: 'Public Announcements',
    title: 'Sample public announcement',
    location: 'Indang, Cavite',
    description: 'Placeholder announcement for the calendar preview. No official notice has been posted.',
    status: 'Active',
    timeZone: EVENT_TIME_ZONE,
    reminderSettings: { enabled: false, schedules: [] },
  },
];

export const EVENT_REMINDER_OPTIONS = [
  { id: 'day-before', label: '1 day before', offsetMinutes: 24 * 60 },
  { id: 'event-day', label: 'On event day', offsetMinutes: 0 },
  { id: 'hour-before', label: '1 hour before', offsetMinutes: 60 },
];

export const RESIDENT_NOTIFICATION_DEFAULTS = {
  eventRemindersEnabled: false,
};
