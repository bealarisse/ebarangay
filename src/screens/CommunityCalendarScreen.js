import { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BUTTON_CONTAINER } from '../styles/buttonLayout';

const C = {
  background: '#F7F5EC',
  white: '#FFFFFF',
  primary: '#244C3B',
  text: '#303A35',
  muted: '#5F6A63',
  border: '#D8DED5',
  sage: '#DCE8DE',
  gold: '#B69A5A',
};

const SAMPLE_EVENTS = [
  {
    id: 'sample-health',
    date: '2026-11-21',
    time: '9:00 AM – 12:00 PM',
    category: 'Health Programs',
    title: 'Sample community health program',
    location: 'Sample location in Indang',
    description: 'Example calendar content for preview purposes. Confirm any real program details with your barangay office.',
  },
  {
    id: 'sample-cleanup',
    date: '2026-11-28',
    time: '7:00 AM – 10:00 AM',
    category: 'Clean-up Drives',
    title: 'Sample neighborhood clean-up',
    location: 'Sample meeting point in Indang',
    description: 'Example calendar content for preview purposes. This is not a confirmed barangay schedule.',
  },
  {
    id: 'sample-meeting',
    date: '2026-12-05',
    time: '3:00 PM – 4:00 PM',
    category: 'Meetings',
    title: 'Sample community meeting',
    location: 'Sample venue in Indang',
    description: 'Example calendar content for preview purposes. Check with barangay staff for official meeting information.',
  },
  {
    id: 'sample-community',
    date: '2026-12-12',
    time: '8:00 AM – 11:00 AM',
    category: 'Community Activities',
    title: 'Sample community activity',
    location: 'Sample venue in Indang',
    description: 'Example calendar content for preview purposes. The activity and its schedule are not confirmed.',
  },
  {
    id: 'sample-notice',
    date: '2026-12-18',
    time: 'All day',
    category: 'Public Announcements',
    title: 'Sample public announcement',
    location: 'Indang, Cavite',
    description: 'Placeholder announcement for the calendar preview. No official notice has been posted.',
  },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function dateKey(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatDate(dateString, options = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) {
  const [year, month, day] = dateString.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-PH', options);
}

function CategoryTag({ category }) {
  return (
    <View style={styles.categoryTag}>
      <Text style={styles.categoryTagText}>{category}</Text>
    </View>
  );
}

export default function CommunityCalendarScreen({ onBack }) {
  const [displayMonth, setDisplayMonth] = useState(() => new Date(2026, 10, 1));
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const year = displayMonth.getFullYear();
  const month = displayMonth.getMonth();

  const monthEvents = useMemo(
    () => SAMPLE_EVENTS.filter((event) => {
      const [eventYear, eventMonth] = event.date.split('-').map(Number);
      return eventYear === year && eventMonth === month + 1;
    }),
    [year, month],
  );
  const eventDates = new Set(monthEvents.map((event) => event.date));
  const upcomingEvents = monthEvents
    .filter((event) => !selectedDate || event.date === selectedDate)
    .sort((a, b) => a.date.localeCompare(b.date));

  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const calendarCells = [
    ...Array.from({ length: firstWeekday }, (_, index) => ({ key: `leading-${index}`, day: null })),
    ...Array.from({ length: daysInMonth }, (_, index) => ({ key: `day-${index + 1}`, day: index + 1 })),
  ];
  while (calendarCells.length % 7 !== 0) {
    calendarCells.push({ key: `trailing-${calendarCells.length}`, day: null });
  }

  const moveMonth = (offset) => {
    setDisplayMonth(new Date(year, month + offset, 1));
    setSelectedDate(null);
  };

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.background} />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to home" onPress={onBack} style={styles.backButton}>
          <Text style={styles.backArrow}>‹</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>Community calendar</Text>
          <Text style={styles.headerSubtitle}>Indang, Cavite</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.sampleNotice}>
          <Text style={styles.sampleTitle}>Sample events only</Text>
          <Text style={styles.sampleText}>These dates and activities are examples for the app preview, not confirmed barangay schedules.</Text>
        </View>

        <View style={styles.calendarCard}>
          <View style={styles.monthHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => moveMonth(-1)} style={styles.monthButton}>
              <Text style={styles.monthArrow}>‹</Text>
            </Pressable>
            <Text style={styles.monthTitle}>{displayMonth.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => moveMonth(1)} style={styles.monthButton}>
              <Text style={styles.monthArrow}>›</Text>
            </Pressable>
          </View>
          <View style={styles.weekRow}>
            {WEEKDAYS.map((weekday) => <Text key={weekday} style={styles.weekday}>{weekday}</Text>)}
          </View>
          <View style={styles.daysGrid}>
            {calendarCells.map((cell) => {
              if (!cell.day) return <View key={cell.key} style={styles.dayCell} />;
              const key = dateKey(year, month, cell.day);
              const hasEvent = eventDates.has(key);
              const selected = selectedDate === key;
              return (
                <Pressable
                  key={cell.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${formatDate(key, { month: 'long', day: 'numeric' })}${hasEvent ? ', scheduled sample event' : ''}`}
                  accessibilityState={{ selected }}
                  onPress={() => setSelectedDate(selected ? null : key)}
                  style={styles.dayCell}
                >
                  <View style={[styles.dayNumberWrap, selected && styles.daySelected]}>
                    <Text style={[styles.dayNumber, selected && styles.dayNumberSelected]}>{cell.day}</Text>
                  </View>
                  {hasEvent ? <View style={[styles.eventDot, selected && styles.eventDotSelected]} /> : null}
                </Pressable>
              );
            })}
          </View>
          <View style={styles.legend}>
            <View style={styles.eventDot} />
            <Text style={styles.legendText}>Sample activity scheduled</Text>
          </View>
        </View>

        <View style={styles.eventsHeader}>
          <View>
            <Text style={styles.sectionTitle}>{selectedDate ? 'Events on selected date' : 'Upcoming events'}</Text>
            <Text style={styles.sectionSubtitle}>{selectedDate ? formatDate(selectedDate) : displayMonth.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })}</Text>
          </View>
          {selectedDate ? <Pressable accessibilityRole="button" onPress={() => setSelectedDate(null)}><Text style={styles.clearFilter}>Show all</Text></Pressable> : null}
        </View>

        {upcomingEvents.length ? upcomingEvents.map((event) => (
          <Pressable key={event.id} accessibilityRole="button" onPress={() => setSelectedEvent(event)} style={styles.eventCard}>
            <View style={styles.eventDateBlock}>
              <Text style={styles.eventMonth}>{formatDate(event.date, { month: 'short' }).toUpperCase()}</Text>
              <Text style={styles.eventDay}>{Number(event.date.slice(-2))}</Text>
            </View>
            <View style={styles.eventCopy}>
              <CategoryTag category={event.category} />
              <Text style={styles.eventTitle}>{event.title}</Text>
              <Text style={styles.eventMeta}>{event.time} · {event.location}</Text>
            </View>
            <Text style={styles.eventChevron}>›</Text>
          </Pressable>
        )) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>{selectedDate ? 'No sample events on this date' : 'No scheduled sample events'}</Text>
            <Text style={styles.emptyText}>{selectedDate ? 'Choose another date or show all events.' : 'There are no sample events listed for this month.'}</Text>
          </View>
        )}
      </ScrollView>

      <Modal visible={Boolean(selectedEvent)} transparent animationType="slide" onRequestClose={() => setSelectedEvent(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.detailSheet}>
            <View style={styles.sheetTopRow}>
              <View style={styles.sheetHandle} />
              <Pressable accessibilityRole="button" accessibilityLabel="Close event details" onPress={() => setSelectedEvent(null)} style={styles.closeButton}>
                <Text style={styles.closeText}>×</Text>
              </Pressable>
            </View>
            {selectedEvent ? (
              <ScrollView contentContainerStyle={styles.detailContent}>
                <CategoryTag category={selectedEvent.category} />
                <Text style={styles.detailTitle}>{selectedEvent.title}</Text>
                <Text style={styles.detailMeta}>{formatDate(selectedEvent.date)} · {selectedEvent.time}</Text>
                <Text style={styles.detailLabel}>Location</Text>
                <Text style={styles.detailBody}>{selectedEvent.location}</Text>
                <Text style={styles.detailLabel}>About this event</Text>
                <Text style={styles.detailBody}>{selectedEvent.description}</Text>
                <View style={styles.detailSampleNotice}>
                  <Text style={styles.detailSampleText}>Sample event only. This is not a confirmed activity or official schedule.</Text>
                </View>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  header: { minHeight: 76, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border },
  backButton: { ...BUTTON_CONTAINER, width: 46, height: 46, marginRight: 10 },
  backArrow: { color: C.primary, fontSize: 34, lineHeight: 38 },
  headerCopy: { flex: 1 },
  headerTitle: { color: C.primary, fontSize: 20, fontWeight: '700' },
  headerSubtitle: { color: C.muted, fontSize: 13, marginTop: 2 },
  content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 28 },
  sampleNotice: { backgroundColor: C.sage, borderLeftWidth: 4, borderLeftColor: C.gold, padding: 12, marginBottom: 15 },
  sampleTitle: { color: C.primary, fontSize: 13, fontWeight: '700' },
  sampleText: { color: C.text, fontSize: 12, lineHeight: 17, marginTop: 3 },
  calendarCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 10, paddingBottom: 12 },
  monthHeader: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthButton: { ...BUTTON_CONTAINER, width: 44, height: 44 },
  monthArrow: { color: C.primary, fontSize: 30, lineHeight: 34 },
  monthTitle: { color: C.text, fontSize: 17, fontWeight: '700' },
  weekRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.border, paddingBottom: 8 },
  weekday: { width: `${100 / 7}%`, textAlign: 'center', color: C.muted, fontSize: 11, fontWeight: '600' },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingTop: 4 },
  dayCell: { width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' },
  dayNumberWrap: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  daySelected: { backgroundColor: C.primary },
  dayNumber: { color: C.text, fontSize: 13 },
  dayNumberSelected: { color: C.white, fontWeight: '700' },
  eventDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.gold },
  eventDotSelected: { backgroundColor: C.white },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 6, paddingTop: 9 },
  legendText: { color: C.muted, fontSize: 11 },
  eventsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 23, marginBottom: 11 },
  sectionTitle: { color: C.text, fontSize: 18, fontWeight: '700' },
  sectionSubtitle: { color: C.muted, fontSize: 12, marginTop: 3 },
  clearFilter: { color: C.primary, fontSize: 13, fontWeight: '700', padding: 8 },
  eventCard: { minHeight: 100, flexDirection: 'row', alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, marginBottom: 9, padding: 12 },
  eventDateBlock: { width: 48, height: 55, alignItems: 'center', justifyContent: 'center', backgroundColor: C.sage, marginRight: 11 },
  eventMonth: { color: C.primary, fontSize: 10, fontWeight: '700' },
  eventDay: { color: C.primary, fontSize: 21, lineHeight: 25, fontWeight: '700' },
  eventCopy: { flex: 1 },
  categoryTag: { alignSelf: 'flex-start', backgroundColor: C.sage, paddingHorizontal: 7, paddingVertical: 3 },
  categoryTagText: { color: C.primary, fontSize: 10, lineHeight: 13, fontWeight: '700' },
  eventTitle: { color: C.text, fontSize: 14, lineHeight: 19, fontWeight: '700', marginTop: 5 },
  eventMeta: { color: C.muted, fontSize: 11, lineHeight: 16, marginTop: 3 },
  eventChevron: { color: C.primary, fontSize: 26, marginLeft: 6 },
  emptyState: { alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 20, paddingVertical: 28 },
  emptyTitle: { color: C.text, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  emptyText: { color: C.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 5 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(20, 35, 27, 0.45)', justifyContent: 'flex-end' },
  detailSheet: { maxHeight: '78%', backgroundColor: C.white, borderTopLeftRadius: 12, borderTopRightRadius: 12, paddingHorizontal: 20, paddingTop: 9 },
  sheetTopRow: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  sheetHandle: { width: 38, height: 4, backgroundColor: C.border },
  closeButton: { ...BUTTON_CONTAINER, position: 'absolute', right: 0, top: 0, width: 42, height: 42 },
  closeText: { color: C.muted, fontSize: 25 },
  detailContent: { paddingTop: 9, paddingBottom: 26 },
  detailTitle: { color: C.text, fontSize: 21, lineHeight: 27, fontWeight: '700', marginTop: 10 },
  detailMeta: { color: C.muted, fontSize: 13, lineHeight: 19, marginTop: 8 },
  detailLabel: { color: C.text, fontSize: 13, fontWeight: '700', marginTop: 21, marginBottom: 4 },
  detailBody: { color: C.muted, fontSize: 14, lineHeight: 21 },
  detailSampleNotice: { backgroundColor: C.sage, padding: 12, marginTop: 20 },
  detailSampleText: { color: C.primary, fontSize: 12, lineHeight: 18, fontWeight: '600' },
});
