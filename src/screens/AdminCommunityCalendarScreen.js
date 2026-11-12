import { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { BUTTON_CONTAINER, BUTTON_LABEL } from '../styles/buttonLayout';

const C = {
  background: '#F7F5EC', white: '#FFFFFF', primary: '#244C3B', text: '#303A35',
  muted: '#5F6A63', border: '#D8DED5', sage: '#DCE8DE', gold: '#B69A5A',
};

const EVENT_CATEGORIES = ['Health Programs', 'Clean-up Drives', 'Meetings', 'Community Activities', 'Public Announcements'];

const SAMPLE_EVENTS = [
  { id: 'sample-health', date: '2026-11-21', time: '9:00 AM – 12:00 PM', category: 'Health Programs', title: 'Sample community health program', location: 'Sample location in Indang', description: 'Example calendar content for preview purposes. Confirm any real program details with your barangay office.', status: 'Active' },
  { id: 'sample-cleanup', date: '2026-11-28', time: '7:00 AM – 10:00 AM', category: 'Clean-up Drives', title: 'Sample neighborhood clean-up', location: 'Sample meeting point in Indang', description: 'Example calendar content only. This is not a confirmed barangay schedule.', status: 'Active' },
  { id: 'sample-meeting', date: '2026-12-05', time: '3:00 PM – 4:00 PM', category: 'Meetings', title: 'Sample community meeting', location: 'Sample venue in Indang', description: 'Example calendar content for preview purposes. Check with barangay staff for official information.', status: 'Active' },
  { id: 'sample-community', date: '2026-12-12', time: '8:00 AM – 11:00 AM', category: 'Community Activities', title: 'Sample community activity', location: 'Sample venue in Indang', description: 'Example calendar content only. The activity and schedule are not confirmed.', status: 'Archived' },
  { id: 'sample-notice', date: '2026-12-18', time: 'All day', category: 'Public Announcements', title: 'Sample public announcement', location: 'Indang, Cavite', description: 'Placeholder announcement for the calendar preview. No official notice has been posted.', status: 'Active' },
];

const EMPTY_EVENT = { title: '', description: '', date: '', time: '', location: '', category: '' };

function formatDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return value;
  return date.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function EventPreview({ event }) {
  const date = event.date || 'Event date';
  const day = /^\d{4}-\d{2}-\d{2}$/.test(event.date) ? String(Number(event.date.slice(-2))) : '—';
  const month = /^\d{4}-\d{2}-\d{2}$/.test(event.date) ? new Date(...event.date.split('-').map((v, i) => i === 1 ? Number(v) - 1 : Number(v))).toLocaleDateString('en-PH', { month: 'short' }).toUpperCase() : 'DATE';
  return (
    <View style={styles.eventPreview}>
      <View style={styles.previewDateBlock}><Text style={styles.previewMonth}>{month}</Text><Text style={styles.previewDay}>{day}</Text></View>
      <View style={styles.previewCopy}>
        <View style={styles.categoryTag}><Text style={styles.categoryTagText}>{event.category || 'Event category'}</Text></View>
        <Text style={styles.previewTitle}>{event.title || 'Event title'}</Text>
        <Text style={styles.previewMeta}>{event.time || 'Event time'} · {event.location || 'Event location'}</Text>
        <Text style={styles.previewDescription}>{event.description || 'Event description appears here.'}</Text>
        <Text style={styles.sampleLabel}>SAMPLE EVENT · NOT CONFIRMED</Text>
      </View>
      <Text accessibilityElementsHidden style={styles.chevron}>›</Text>
    </View>
  );
}

function ActionButton({ label, onPress, secondary = false, danger = false }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={[styles.actionButton, secondary && styles.secondaryButton, danger && styles.dangerButton]}><Text style={[styles.actionButtonText, secondary && styles.secondaryButtonText, danger && styles.dangerButtonText]}>{label}</Text></Pressable>;
}

export default function AdminCommunityCalendarScreen({ onBack, embedded = false }) {
  const [events, setEvents] = useState(SAMPLE_EVENTS);
  const [filter, setFilter] = useState('All');
  const [formOpen, setFormOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_EVENT);
  const [errors, setErrors] = useState({});

  const visibleEvents = useMemo(() => events
    .filter((event) => filter === 'All' || event.status === filter)
    .sort((a, b) => a.date.localeCompare(b.date)), [events, filter]);

  const updateForm = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const openCreate = () => { setEditingId(null); setForm(EMPTY_EVENT); setErrors({}); setFormOpen(true); };
  const openEdit = (event) => {
    setEditingId(event.id);
    setForm({ title: event.title, description: event.description, date: event.date, time: event.time, location: event.location, category: event.category });
    setErrors({});
    setFormOpen(true);
  };

  const validate = () => {
    const next = {};
    if (!form.title.trim()) next.title = 'Enter an event title.';
    if (!form.description.trim()) next.description = 'Enter an event description.';
    if (!form.category) next.category = 'Choose an event category.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date.trim())) next.date = 'Use YYYY-MM-DD for the event date.';
    else {
      const [year, month, day] = form.date.trim().split('-').map(Number);
      const parsed = new Date(year, month - 1, day);
      if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) next.date = 'Enter a valid calendar date.';
    }
    if (!form.time.trim()) next.time = 'Enter a time or “All day”.';
    if (!form.location.trim()) next.location = 'Enter an event location.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const save = (status = 'Active') => {
    if (!validate()) return;
    const updated = { ...form, title: form.title.trim(), description: form.description.trim(), date: form.date.trim(), time: form.time.trim(), location: form.location.trim(), status };
    setEvents((current) => editingId
      ? current.map((event) => event.id === editingId ? { ...event, ...updated } : event)
      : [{ id: `local-event-${Date.now()}`, ...updated }, ...current]);
    setFormOpen(false);
    setPreviewOpen(false);
    setEditingId(null);
    setForm(EMPTY_EVENT);
    setErrors({});
  };

  const archiveEvent = (event) => setEvents((current) => current.map((item) => item.id === event.id ? { ...item, status: item.status === 'Archived' ? 'Active' : 'Archived' } : item));
  const deleteEvent = (event) => Alert.alert('Delete sample event?', 'This removes the event from this local preview only. No backend record will be changed.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => setEvents((current) => current.filter((item) => item.id !== event.id)) },
  ]);
  const fieldError = (key) => errors[key] ? <Text style={styles.errorText}>{errors[key]}</Text> : null;

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.background} />
      {embedded ? <View style={styles.embeddedHeader}><Text style={styles.headerTitle}>Community calendar</Text><Text style={styles.headerSubtitle}>Admin preview · Indang, Cavite</Text></View> : <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to admin dashboard" onPress={onBack} style={styles.backButton}><Text style={styles.backArrow}>‹</Text></Pressable>
        <View style={styles.headerCopy}><Text style={styles.headerTitle}>Community calendar</Text><Text style={styles.headerSubtitle}>Admin preview · Indang, Cavite</Text></View>
      </View>}

      <View style={styles.sampleNotice}><Text style={styles.sampleTitle}>Sample events only</Text><Text style={styles.sampleText}>Events and changes are local preview data. No backend is connected, and no official schedule is being published.</Text></View>

      <View style={styles.toolbar}><Text style={styles.sectionTitle}>Manage events</Text><ActionButton label="+ Add event" onPress={openCreate} /></View>
      <View style={styles.filters}>
        {['All', 'Active', 'Archived'].map((status) => <Pressable key={status} accessibilityRole="button" accessibilityState={{ selected: filter === status }} onPress={() => setFilter(status)} style={[styles.filterChip, filter === status && styles.filterSelected]}><Text style={[styles.filterText, filter === status && styles.filterTextSelected]}>{status}</Text></Pressable>)}
      </View>

      <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.resultCount}>{visibleEvents.length} sample {visibleEvents.length === 1 ? 'event' : 'events'}</Text>
        {visibleEvents.length ? visibleEvents.map((event) => (
          <View key={event.id} style={[styles.listEvent, event.status === 'Archived' && styles.archivedEvent]}>
            <View style={styles.listDateBlock}><Text style={styles.listMonth}>{new Date(...event.date.split('-').map((part, index) => index === 1 ? Number(part) - 1 : Number(part))).toLocaleDateString('en-PH', { month: 'short' }).toUpperCase()}</Text><Text style={styles.listDay}>{Number(event.date.slice(-2))}</Text></View>
            <View style={styles.listEventCopy}>
              <View style={styles.listEventTop}><View style={styles.categoryTag}><Text style={styles.categoryTagText}>{event.category}</Text></View><Text style={styles.eventState}>{event.status === 'Archived' ? 'Archived' : 'SAMPLE'}</Text></View>
              <Text style={styles.eventTitle}>{event.title}</Text>
              <Text style={styles.eventMeta}>{formatDate(event.date)} · {event.time}</Text>
              <Text numberOfLines={1} style={styles.eventMeta}>{event.location}</Text>
              <View style={styles.eventActions}><ActionButton label="Preview" secondary onPress={() => { setForm({ title: event.title, description: event.description, date: event.date, time: event.time, location: event.location, category: event.category }); setPreviewOpen(true); }} /><ActionButton label="Edit" secondary onPress={() => openEdit(event)} /><ActionButton label={event.status === 'Archived' ? 'Restore' : 'Archive'} secondary onPress={() => archiveEvent(event)} /><ActionButton label="Delete" danger secondary onPress={() => deleteEvent(event)} /></View>
            </View>
          </View>
        )) : <View style={styles.emptyState}><Text style={styles.emptyTitle}>No sample events</Text><Text style={styles.emptyText}>Add an event or select another status filter.</Text></View>}
      </ScrollView>

      <Modal visible={formOpen} animationType="slide" onRequestClose={() => { setFormOpen(false); setPreviewOpen(false); }}>
        <View style={styles.modalScreen}>
          <View style={styles.modalHeader}><Pressable accessibilityRole="button" onPress={() => { setFormOpen(false); setPreviewOpen(false); }} style={styles.modalCancel}><Text style={styles.modalCancelText}>Cancel</Text></Pressable><Text style={styles.modalTitle}>{editingId ? 'Edit event' : 'Add event'}</Text><View style={styles.headerSpacer} /></View>
          <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
            <View style={styles.formNotice}><Text style={styles.formNoticeText}>Sample event editor. Saved items remain on this screen only.</Text></View>
            <Text style={styles.label}>Event title *</Text><TextInput accessibilityLabel="Event title" value={form.title} onChangeText={(value) => updateForm('title', value)} placeholder="Enter event title" placeholderTextColor={C.muted} maxLength={100} style={styles.input} />{fieldError('title')}
            <Text style={styles.label}>Description *</Text><TextInput accessibilityLabel="Event description" value={form.description} onChangeText={(value) => updateForm('description', value)} placeholder="Describe the event" placeholderTextColor={C.muted} multiline textAlignVertical="top" maxLength={1200} style={[styles.input, styles.multilineInput]} />{fieldError('description')}
            <Text style={styles.label}>Date * (YYYY-MM-DD)</Text><TextInput accessibilityLabel="Event date" value={form.date} onChangeText={(value) => updateForm('date', value)} placeholder="2026-12-20" placeholderTextColor={C.muted} style={styles.input} autoCapitalize="none" />{fieldError('date')}
            <Text style={styles.label}>Time *</Text><TextInput accessibilityLabel="Event time" value={form.time} onChangeText={(value) => updateForm('time', value)} placeholder="9:00 AM – 12:00 PM or All day" placeholderTextColor={C.muted} style={styles.input} />{fieldError('time')}
            <Text style={styles.label}>Location *</Text><TextInput accessibilityLabel="Event location" value={form.location} onChangeText={(value) => updateForm('location', value)} placeholder="Enter venue or meeting point" placeholderTextColor={C.muted} style={styles.input} maxLength={200} />{fieldError('location')}
            <Text style={styles.label}>Category *</Text>
            <View style={styles.categoryList}>{EVENT_CATEGORIES.map((category) => <Pressable key={category} accessibilityRole="button" accessibilityState={{ selected: form.category === category }} onPress={() => { updateForm('category', category); setErrors((current) => ({ ...current, category: undefined })); }} style={[styles.categoryOption, form.category === category && styles.categorySelected]}><Text style={[styles.categoryText, form.category === category && styles.categoryTextSelected]}>{category}</Text></Pressable>)}</View>{fieldError('category')}
            <Text style={styles.sectionTitle}>Resident calendar preview</Text><EventPreview event={form} />
            <View style={styles.formActions}><ActionButton label="Full preview" secondary onPress={() => { if (validate()) setPreviewOpen(true); }} /><ActionButton label="Save sample event" onPress={() => save('Active')} /></View>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={previewOpen} animationType="slide" onRequestClose={() => setPreviewOpen(false)}>
        <View style={styles.modalScreen}>
          <View style={styles.modalHeader}><Pressable accessibilityRole="button" onPress={() => setPreviewOpen(false)} style={styles.modalCancel}><Text style={styles.modalCancelText}>Back to edit</Text></Pressable><Text style={styles.modalTitle}>Event preview</Text><View style={styles.headerSpacer} /></View>
          <ScrollView contentContainerStyle={styles.previewContent}><Text style={styles.previewHint}>Resident Community Calendar style · sample only</Text><EventPreview event={form} /><Text style={styles.previewDescriptionFull}>{form.description}</Text><Text style={styles.previewLocationLabel}>Location</Text><Text style={styles.previewLocation}>{form.location || 'Event location'}</Text><View style={styles.formNotice}><Text style={styles.formNoticeText}>This preview does not publish an official event or update the Resident calendar.</Text></View><View style={styles.formActions}><ActionButton label="Back to edit" secondary onPress={() => setPreviewOpen(false)} /><ActionButton label="Save sample event" onPress={() => save('Active')} /></View></ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  header: { minHeight: 76, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border },
  embeddedHeader: { minHeight: 64, justifyContent: 'center', paddingHorizontal: 18, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border },
  backButton: { ...BUTTON_CONTAINER, width: 46, height: 46, marginRight: 10 },
  backArrow: { color: C.primary, fontSize: 34, lineHeight: 38 },
  headerCopy: { flex: 1 },
  headerTitle: { color: C.primary, fontSize: 19, fontWeight: '700' },
  headerSubtitle: { color: C.muted, fontSize: 12, marginTop: 2 },
  sampleNotice: { backgroundColor: C.sage, borderLeftWidth: 4, borderLeftColor: C.gold, padding: 12, marginHorizontal: 16, marginTop: 13 },
  sampleTitle: { color: C.primary, fontSize: 12, fontWeight: '700' },
  sampleText: { color: C.text, fontSize: 11, lineHeight: 16, marginTop: 3 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 },
  sectionTitle: { color: C.text, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  actionButton: { ...BUTTON_CONTAINER, minHeight: 39, backgroundColor: C.primary, borderWidth: 1, borderColor: C.primary, paddingHorizontal: 11 },
  actionButtonText: { ...BUTTON_LABEL, color: C.white, fontSize: 10, fontWeight: '700' },
  secondaryButton: { backgroundColor: C.white, borderColor: C.border },
  secondaryButtonText: { ...BUTTON_LABEL, color: C.primary },
  dangerButton: { borderColor: '#D9B5AE' },
  dangerButtonText: { ...BUTTON_LABEL, color: '#8A3B32' },
  filters: { minHeight: 54, flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 8 },
  filterChip: { ...BUTTON_CONTAINER, flex: 1, minWidth: 0, flexShrink: 1, height: 36, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 8 },
  filterSelected: { backgroundColor: C.primary, borderColor: C.primary },
  filterText: { color: C.text, fontSize: 11, fontWeight: '600' },
  filterTextSelected: { color: C.white },
  listContent: { paddingHorizontal: 16, paddingBottom: 28 },
  resultCount: { color: C.muted, fontSize: 11, marginBottom: 8 },
  listEvent: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 11, marginBottom: 9 },
  archivedEvent: { opacity: 0.72 },
  listDateBlock: { width: 48, height: 55, alignItems: 'center', justifyContent: 'center', backgroundColor: C.sage, marginRight: 10 },
  listMonth: { color: C.primary, fontSize: 9, fontWeight: '700' },
  listDay: { color: C.primary, fontSize: 21, lineHeight: 25, fontWeight: '700' },
  listEventCopy: { flex: 1 },
  listEventTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  categoryTag: { alignSelf: 'flex-start', backgroundColor: C.sage, paddingHorizontal: 7, paddingVertical: 3 },
  categoryTagText: { color: C.primary, fontSize: 9, lineHeight: 12, fontWeight: '700' },
  eventState: { color: C.muted, fontSize: 8, fontWeight: '700' },
  eventTitle: { color: C.text, fontSize: 13, lineHeight: 18, fontWeight: '700', marginTop: 6 },
  eventMeta: { color: C.muted, fontSize: 9, lineHeight: 14, marginTop: 3 },
  eventActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 8 },
  emptyState: { alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 22 },
  emptyTitle: { color: C.text, fontSize: 14, fontWeight: '700' },
  emptyText: { color: C.muted, fontSize: 11, marginTop: 4 },
  modalScreen: { flex: 1, backgroundColor: C.background },
  modalHeader: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border },
  modalCancel: { ...BUTTON_CONTAINER, minWidth: 78, minHeight: 42 },
  modalCancelText: { ...BUTTON_LABEL, color: C.primary, fontSize: 11, fontWeight: '700' },
  modalTitle: { color: C.text, fontSize: 16, fontWeight: '700', textAlign: 'center', flex: 1 },
  headerSpacer: { minWidth: 78 },
  formContent: { padding: 16, paddingBottom: 30 },
  formNotice: { backgroundColor: C.sage, borderLeftWidth: 3, borderLeftColor: C.gold, padding: 10, marginBottom: 13 },
  formNoticeText: { color: C.text, fontSize: 10, lineHeight: 15 },
  label: { color: C.text, fontSize: 12, fontWeight: '700', marginTop: 12, marginBottom: 6 },
  input: { minHeight: 46, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 11, color: C.text, fontSize: 13 },
  multilineInput: { minHeight: 100, paddingTop: 10 },
  errorText: { color: '#8A3B32', fontSize: 10, lineHeight: 15, marginTop: 4 },
  categoryList: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  categoryOption: { minHeight: 38, justifyContent: 'center', borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 9 },
  categorySelected: { borderColor: C.primary, backgroundColor: C.sage },
  categoryText: { color: C.text, fontSize: 10, fontWeight: '600' },
  categoryTextSelected: { color: C.primary, fontWeight: '700' },
  eventPreview: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 12, marginTop: 8 },
  previewDateBlock: { width: 48, height: 55, alignItems: 'center', justifyContent: 'center', backgroundColor: C.sage, marginRight: 11 },
  previewMonth: { color: C.primary, fontSize: 10, fontWeight: '700' },
  previewDay: { color: C.primary, fontSize: 21, lineHeight: 25, fontWeight: '700' },
  previewCopy: { flex: 1 },
  previewTitle: { color: C.text, fontSize: 14, lineHeight: 19, fontWeight: '700', marginTop: 5 },
  previewMeta: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 3 },
  previewDescription: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 6 },
  sampleLabel: { color: '#806521', fontSize: 8, fontWeight: '700', marginTop: 8 },
  chevron: { color: C.primary, fontSize: 25, marginLeft: 5 },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  previewContent: { padding: 16, paddingBottom: 30 },
  previewHint: { color: C.muted, fontSize: 11, marginBottom: 4 },
  previewDescriptionFull: { color: C.text, fontSize: 13, lineHeight: 20, marginTop: 16 },
  previewLocationLabel: { color: C.text, fontSize: 12, fontWeight: '700', marginTop: 17 },
  previewLocation: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
});
