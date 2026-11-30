import { useEffect, useMemo, useState } from 'react';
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
import { EVENT_REMINDER_OPTIONS } from '../data/communityEvents';
import { listCommunityEvents } from '../services/authApi';
import { BottomNavigation } from './HomeScreen';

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

function reminderLabel(event) {
  const labels = EVENT_REMINDER_OPTIONS.filter((option) => event.reminderSettings.schedules.includes(option.id)).map((option) => option.label);
  return `Reminder · ${labels.join(', ')}`;
}

export default function CommunityCalendarScreen({ onBack, onNavigate, eventData, eventDataLoading, eventDataError = '', onRetryEvents, residentRemindersEnabled = false, requestNotificationCount = 0 }) {
  const [loadedEvents, setLoadedEvents] = useState([]);
  const [loading,setLoading]=useState(!Array.isArray(eventData));
  const [loadError,setLoadError]=useState('');
  const refreshEvents = async () => {
    setLoading(true);setLoadError('');
    try { const result=await listCommunityEvents();setLoadedEvents(Array.isArray(result.events)?result.events:[]); }
    catch(error){setLoadError(error.message||'Unable to load events.');}
    finally{setLoading(false);}
  };
  useEffect(() => {
    if (Array.isArray(eventData)) return undefined;
    let active = true;
    listCommunityEvents().then((result) => {
      if (active) setLoadedEvents(Array.isArray(result.events) ? result.events : []);
    }).catch((error) => {
      if (active) setLoadError(error.message || 'Unable to load events.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [eventData]);
  const events = Array.isArray(eventData) ? eventData : loadedEvents;
  const displayLoading = typeof eventDataLoading === 'boolean' ? eventDataLoading : loading;
  const displayError = eventDataError || loadError;
  const handleRefresh = onRetryEvents || refreshEvents;
  const [displayMonth, setDisplayMonth] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const year = displayMonth.getFullYear();
  const month = displayMonth.getMonth();

  const monthEvents = useMemo(
    () => events.filter((event) => {
      const [eventYear, eventMonth] = event.date.split('-').map(Number);
      return event.status !== 'Cancelled' && eventYear === year && eventMonth === month + 1;
    }),
    [events, year, month],
  );
  const eventDates = new Set(monthEvents.map((event) => event.date));
  const today = new Date();
  const todayKey = dateKey(today.getFullYear(), today.getMonth(), today.getDate());
  const upcomingEvents = monthEvents
    .filter((event) => selectedDate ? event.date === selectedDate : event.date >= todayKey)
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
        <Pressable accessibilityRole="button" accessibilityLabel="Refresh community events" disabled={displayLoading} onPress={handleRefresh} style={styles.refreshButton}><Text style={styles.refreshText}>{displayLoading?'Loading':'Refresh'}</Text></Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {displayLoading ? <Text style={styles.sectionSubtitle}>Loading community events…</Text> : displayError ? <View style={styles.emptyState}><Text style={styles.emptyTitle}>{events.length ? 'Events may be out of date' : 'Unable to load events'}</Text><Text style={styles.emptyText}>{displayError}</Text><Pressable accessibilityRole="button" onPress={handleRefresh} style={styles.retryButton}><Text style={styles.retryText}>Retry</Text></Pressable></View> : null}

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
                  accessibilityLabel={`${formatDate(key, { month: 'long', day: 'numeric' })}${hasEvent ? ', scheduled community event' : ''}`}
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
            <Text style={styles.legendText}>Community event scheduled</Text>
          </View>
        </View>

        <View style={styles.eventsHeader}>
          <View>
            <Text style={styles.sectionTitle}>{selectedDate ? 'Events on selected date' : 'Upcoming events'}</Text>
            <Text style={styles.sectionSubtitle}>{selectedDate ? formatDate(selectedDate) : displayMonth.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })}</Text>
          </View>
          {selectedDate ? <Pressable accessibilityRole="button" onPress={() => setSelectedDate(null)}><Text style={styles.clearFilter}>Show all</Text></Pressable> : null}
        </View>

        {!displayLoading && upcomingEvents.length ? upcomingEvents.map((event) => (
          <Pressable key={event.id} accessibilityRole="button" onPress={() => setSelectedEvent(event)} style={styles.eventCard}>
            <View style={styles.eventDateBlock}>
              <Text style={styles.eventMonth}>{formatDate(event.date, { month: 'short' }).toUpperCase()}</Text>
              <Text style={styles.eventDay}>{Number(event.date.slice(-2))}</Text>
            </View>
            <View style={styles.eventCopy}>
              <CategoryTag category={event.category} />
              <Text style={styles.eventTitle}>{event.title}</Text>
              <Text style={styles.eventMeta}>{event.time} · {event.location}</Text>
              {residentRemindersEnabled && event.reminderSettings?.enabled && event.reminderSettings.schedules.length ? <Text style={styles.eventReminder}>{reminderLabel(event)}</Text> : null}
            </View>
            <Text style={styles.eventChevron}>›</Text>
          </Pressable>
        )) : !displayLoading && !displayError ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>{selectedDate ? 'No events on this date' : 'No scheduled events'}</Text>
            <Text style={styles.emptyText}>{selectedDate ? 'Choose another date or show all events.' : 'There are no events listed for this month.'}</Text>
          </View>
        ) : null}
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
                {residentRemindersEnabled && selectedEvent.reminderSettings?.enabled && selectedEvent.reminderSettings.schedules.length ? <Text style={styles.detailReminder}>{reminderLabel(selectedEvent)}</Text> : null}
                <Text style={styles.detailLabel}>Location</Text>
                <Text style={styles.detailBody}>{selectedEvent.location}</Text>
                <Text style={styles.detailLabel}>About this event</Text>
                <Text style={styles.detailBody}>{selectedEvent.description}</Text>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
      {onNavigate ? <BottomNavigation active="Home" onChange={onNavigate} notificationCount={requestNotificationCount} /> : null}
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
  refreshButton: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, backgroundColor: C.sage },
  refreshText: { color: C.primary, fontSize: 12, fontWeight: '700' },
  content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 28 },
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
  eventReminder: { color: C.primary, fontSize: 10, lineHeight: 14, fontWeight: '600', marginTop: 5 },
  eventChevron: { color: C.primary, fontSize: 26, marginLeft: 6 },
  emptyState: { alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 20, paddingVertical: 28 },
  emptyTitle: { color: C.text, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  emptyText: { color: C.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 5 },
  retryButton: { paddingHorizontal: 18, paddingVertical: 10, backgroundColor: C.primary, marginTop: 14 },
  retryText: { color: C.white, fontSize: 12, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(20, 35, 27, 0.45)', justifyContent: 'flex-end' },
  detailSheet: { maxHeight: '78%', backgroundColor: C.white, borderTopLeftRadius: 12, borderTopRightRadius: 12, paddingHorizontal: 20, paddingTop: 9 },
  sheetTopRow: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  sheetHandle: { width: 38, height: 4, backgroundColor: C.border },
  closeButton: { ...BUTTON_CONTAINER, position: 'absolute', right: 0, top: 0, width: 42, height: 42 },
  closeText: { color: C.muted, fontSize: 25 },
  detailContent: { paddingTop: 9, paddingBottom: 26 },
  detailTitle: { color: C.text, fontSize: 21, lineHeight: 27, fontWeight: '700', marginTop: 10 },
  detailMeta: { color: C.muted, fontSize: 13, lineHeight: 19, marginTop: 8 },
  detailReminder: { color: C.primary, fontSize: 12, lineHeight: 17, fontWeight: '600', marginTop: 8 },
  detailLabel: { color: C.text, fontSize: 13, fontWeight: '700', marginTop: 21, marginBottom: 4 },
  detailBody: { color: C.muted, fontSize: 14, lineHeight: 21 },
});
