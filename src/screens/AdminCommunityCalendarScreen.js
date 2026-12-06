import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '../components/PlatformDateTimePicker';
import { BUTTON_CONTAINER, BUTTON_LABEL } from '../styles/buttonLayout';
import { EVENT_REMINDER_OPTIONS, EVENT_TIME_ZONE } from '../data/communityEvents';
import { createAdminCommunityEvent, deleteAdminCommunityEvent, listAdminCommunityEvents, updateAdminCommunityEvent } from '../services/authApi';

import { showAlert } from '../utils/dialogs';
const C = {
  background: '#F7F5EC', white: '#FFFFFF', primary: '#244C3B', text: '#303A35',
  muted: '#5F6A63', border: '#D8DED5', sage: '#DCE8DE', gold: '#B69A5A',
};

const EVENT_CATEGORIES = ['Health Programs', 'Clean-up Drives', 'Meetings', 'Community Activities', 'Public Announcements'];

const EMPTY_EVENT = { title: '', description: '', date: '', time: '', location: '', category: '', timeZone: EVENT_TIME_ZONE, reminderSettings: { enabled: false, schedules: [] } };

function dateValue(value) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day, 12);
    if (date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day) return date;
  }
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  return today;
}

function timeValue(value) {
  const match = value.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  const time = new Date();
  time.setSeconds(0, 0);
  if (match) {
    let hours = Number(match[1]) % 12;
    if (match[3]?.toUpperCase() === 'PM') hours += 12;
    time.setHours(hours, Number(match[2]), 0, 0);
  } else {
    time.setHours(9, 0, 0, 0);
  }
  return time;
}

function formatTime(value) {
  return value.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
}

function formatDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return value;
  return date.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function EventPreview({ event }) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(event.date) ? String(Number(event.date.slice(-2))) : '';
  const month = /^\d{4}-\d{2}-\d{2}$/.test(event.date) ? new Date(...event.date.split('-').map((v, i) => i === 1 ? Number(v) - 1 : Number(v))).toLocaleDateString('en-PH', { month: 'short' }).toUpperCase() : '';
  return (
    <View style={styles.eventPreview}>
      <View style={styles.previewDateBlock}><Text style={styles.previewMonth}>{month}</Text><Text style={styles.previewDay}>{day}</Text></View>
      <View style={styles.previewCopy}>
        <View style={styles.categoryTag}><Text style={styles.categoryTagText}>{event.category || ''}</Text></View>
        <Text style={styles.previewTitle}>{event.title}</Text>
        <Text style={styles.previewMeta}>{event.time} · {event.location}</Text>
        <Text style={styles.previewDescription}>{event.description}</Text>
        {event.reminderSettings?.enabled && event.reminderSettings.schedules.length ? <Text style={styles.previewReminder}>Reminders · {EVENT_REMINDER_OPTIONS.filter((item) => event.reminderSettings.schedules.includes(item.id)).map((item) => item.label).join(', ')}</Text> : null}
      </View>
      <Text accessibilityElementsHidden style={styles.chevron}>›</Text>
    </View>
  );
}

function ActionButton({ label, onPress, secondary = false, danger = false, style }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={[styles.actionButton, secondary && styles.secondaryButton, danger && styles.dangerButton, style]}><Text style={[styles.actionButtonText, secondary && styles.secondaryButtonText, danger && styles.dangerButtonText]}>{label}</Text></Pressable>;
}

export default function AdminCommunityCalendarScreen({ onBack, embedded = false, eventData, onEventsChange, onEventChangeNotice, token }) {
  const events = useMemo(() => Array.isArray(eventData) ? eventData : [], [eventData]);

  const [filter, setFilter] = useState('All');
  const [formOpen, setFormOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewFromForm, setPreviewFromForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_EVENT);
  const [errors, setErrors] = useState({});
  const [pickerMode, setPickerMode] = useState(null);
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState('');
  const [saving, setSaving] = useState(false);
  const loadEvents = async () => {
    setLoading(true);
    setLoadError('');
    try {
      if (!token) throw new Error('Sign in again to manage events.');
      const result = await listAdminCommunityEvents(token);
      onEventsChange?.(Array.isArray(result.events) ? result.events : []);
      return true;
    } catch (error) {
      setLoadError(error.message || 'Unable to load events.');
      return false;
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    let active = true;
    if (!token) {
      Promise.resolve().then(() => { if (active) { setLoadError('Sign in again to manage events.'); setLoading(false); } });
      return () => { active = false; };
    }
    listAdminCommunityEvents(token).then((result) => {
      if (active) onEventsChange?.(Array.isArray(result.events) ? result.events : []);
    }).catch((error) => {
      if (active) setLoadError(error.message || 'Unable to load events.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, onEventsChange]);

  const visibleEvents = useMemo(() => events
    .filter((event) => filter === 'All' || event.status === filter)
    .sort((a, b) => a.date.localeCompare(b.date)), [events, filter]);

  const updateForm = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const updateField = (key, value) => {
    updateForm(key, value);
    setErrors((current) => current[key] ? { ...current, [key]: undefined } : current);
  };
  const openPicker = (mode) => {
    const value = mode === 'date' ? dateValue(form.date) : timeValue(form.time);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode,
        is24Hour: false,
        onValueChange: (_event, selectedValue) => {
          if (!selectedValue) return;
          updateField(mode, mode === 'date'
            ? `${selectedValue.getFullYear()}-${String(selectedValue.getMonth() + 1).padStart(2, '0')}-${String(selectedValue.getDate()).padStart(2, '0')}`
            : formatTime(selectedValue));
        },
      });
    } else {
      setPickerMode(mode);
    }
  };
  const onPickerValueChange = (_event, selectedValue) => {
    if (!selectedValue || !pickerMode) return;
    updateField(pickerMode, pickerMode === 'date'
      ? `${selectedValue.getFullYear()}-${String(selectedValue.getMonth() + 1).padStart(2, '0')}-${String(selectedValue.getDate()).padStart(2, '0')}`
      : formatTime(selectedValue));
  };
  const closeForm = () => {
    setFormOpen(false);
    setPreviewOpen(false);
    setPreviewFromForm(false);
    setPickerMode(null);
    setEditingId(null);
    setForm(EMPTY_EVENT);
    setErrors({});
  };
  const openCreate = () => { setEditingId(null); setForm(EMPTY_EVENT); setErrors({}); setFormOpen(true); };
  const openEdit = (event) => {
    if (event.sourceAnnouncementId) {
      showAlert('Edit announcement', 'Calendar details for this event are managed from Admin Announcements.');
      return;
    }
    setEditingId(event.id);
    setForm({ ...EMPTY_EVENT, ...event, reminderSettings: { enabled: Boolean(event.reminderSettings?.enabled), schedules: event.reminderSettings?.schedules || [] } });
    setErrors({});
    setFormOpen(true);
  };

  const validate = () => {
    const next = {};
    if (!form.title.trim()) next.title = 'Enter an event title.';
    if (!form.description.trim()) next.description = 'Enter an event description.';
    if (!form.category) next.category = 'Choose an event category.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date.trim())) next.date = 'Select an event date.';
    else {
      const [year, month, day] = form.date.trim().split('-').map(Number);
      const parsed = new Date(year, month - 1, day);
      if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) next.date = 'Select a valid calendar date.';
    }
    if (!form.time.trim()) next.time = 'Select an event time.';
    if (!form.location.trim()) next.location = 'Enter an event location.';
    if (form.reminderSettings.enabled && !form.reminderSettings.schedules.length) next.reminderSettings = 'Choose at least one reminder time or turn reminders off.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const save = async (status = 'Active') => {
    if (saving) return;
    if (!validate()) return;
    const previousStatus = editingId ? events.find((event) => event.id === editingId)?.status : null;
    const updated = { ...form, title: form.title.trim(), description: form.description.trim(), date: form.date.trim(), time: form.time.trim(), location: form.location.trim(), timeZone: EVENT_TIME_ZONE, reminderSettings: { enabled: Boolean(form.reminderSettings.enabled), schedules: [...form.reminderSettings.schedules] }, status: previousStatus || status };
    let savedEvent;
    setSaving(true);
    try {
      const result = editingId
        ? await updateAdminCommunityEvent(token, editingId, updated)
        : await createAdminCommunityEvent(token, updated);
      if (!result?.event?.id) throw new Error('The server did not confirm that the event was saved. Refresh the event list and try again.');
      savedEvent = result.event;
    } catch (error) {
      showAlert('Unable to save event', error.message || 'Please try again.');
      setSaving(false);
      return;
    }
    const listReloaded = await loadEvents();
    setSaving(false);
    if (!listReloaded) {
      showAlert('Event saved; list refresh failed', 'The server saved the event, but the list could not be refreshed. ' + (loadError || 'Refresh the list to confirm it appears.'));
      return;
    }
    try {
      if (editingId) onEventChangeNotice?.(savedEvent, 'updated');
    } catch {
      showAlert('Event saved', 'The event was saved, but a follow-up update could not be completed.');
    }
    setFormOpen(false);setPreviewOpen(false);setEditingId(null);setForm(EMPTY_EVENT);setErrors({});
    showAlert(editingId ? 'Event updated' : 'Event saved', editingId ? 'The calendar event and its reminder settings have been updated.' : 'The event and its reminder settings have been saved.');
  };
  const setEventStatus=async(event,status,cancelledAt=null)=>{if(event.sourceAnnouncementId){showAlert('Manage announcement', 'This calendar event follows its announcement publication status.');return;}try{const result=await updateAdminCommunityEvent(token,event.id,{...event,status,cancelledAt});await loadEvents();onEventChangeNotice?.(result.event,status==='Cancelled'?'cancelled':'updated');}catch(error){showAlert('Unable to update event',error.message||'Please try again.');}};
  const archiveEvent=(event)=>setEventStatus(event,event.status==='Archived'?'Active':'Archived');
  const restoreCancelledEvent=(event)=>setEventStatus(event,'Active',null);
  const cancelEvent=(event)=>showAlert('Cancel this event?','This will mark the event as cancelled.',[{text:'Keep event',style:'cancel'},{text:'Cancel event',style:'destructive',onPress:()=>setEventStatus(event,'Cancelled',new Date().toISOString())}]);
  const deleteEvent=(event)=>{if(event.sourceAnnouncementId){showAlert('Manage announcement', 'Delete this calendar listing by managing its announcement.');return;}showAlert('Delete event?','This event will be removed.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:async()=>{try{await deleteAdminCommunityEvent(token,event.id);await loadEvents();}catch(error){showAlert('Unable to delete event',error.message||'Please try again.');}}}]);};
  const toggleReminderSchedule = (scheduleId) => {
    const current = form.reminderSettings.schedules;
    updateField('reminderSettings', { ...form.reminderSettings, schedules: current.includes(scheduleId) ? current.filter((item) => item !== scheduleId) : [...current, scheduleId] });
  };
  const fieldError = (key) => errors[key] ? <Text style={styles.errorText}>{errors[key]}</Text> : null;

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.background} />
      {embedded ? <View style={styles.embeddedHeader}><View><Text style={styles.headerTitle}>Community calendar</Text><Text style={styles.headerSubtitle}>Indang, Cavite</Text></View><ActionButton label={loading?'Loading':'Refresh'} secondary onPress={loadEvents} /></View> : <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to admin dashboard" onPress={onBack} style={styles.backButton}><Text style={styles.backArrow}>‹</Text></Pressable>
        <View style={styles.headerCopy}><Text style={styles.headerTitle}>Community calendar</Text><Text style={styles.headerSubtitle}>Indang, Cavite</Text></View><ActionButton label={loading?'Loading':'Refresh'} secondary onPress={loadEvents} />
      </View>}

      <View style={styles.toolbar}><Text style={styles.sectionTitle}>Manage events</Text><ActionButton label="+ Add event" onPress={openCreate} /></View>
      <View style={styles.filters}>
        {['All', 'Active', 'Archived', 'Cancelled'].map((status) => <Pressable key={status} accessibilityRole="button" accessibilityState={{ selected: filter === status }} onPress={() => setFilter(status)} style={[styles.filterChip, filter === status && styles.filterSelected]}><Text style={[styles.filterText, filter === status && styles.filterTextSelected]}>{status}</Text></Pressable>)}
      </View>

      <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {loading ? <Text style={styles.resultCount}>Loading events…</Text> : loadError ? <View style={styles.emptyState}><Text style={styles.emptyTitle}>Unable to load events</Text><Text style={styles.emptyText}>{loadError}</Text><ActionButton label="Retry" onPress={loadEvents} /></View> : <Text style={styles.resultCount}>{visibleEvents.length} {visibleEvents.length === 1 ? 'event' : 'events'}</Text>}
        {!loading && !loadError && visibleEvents.length ? visibleEvents.map((event) => (
          <View key={event.id} style={[styles.listEvent, event.status === 'Archived' && styles.archivedEvent, event.status === 'Cancelled' && styles.cancelledEvent]}>
            <View style={styles.listDateBlock}><Text style={styles.listMonth}>{new Date(...event.date.split('-').map((part, index) => index === 1 ? Number(part) - 1 : Number(part))).toLocaleDateString('en-PH', { month: 'short' }).toUpperCase()}</Text><Text style={styles.listDay}>{Number(event.date.slice(-2))}</Text></View>
            <View style={styles.listEventCopy}>
              <View style={styles.listEventTop}><View style={styles.categoryTag}><Text style={styles.categoryTagText}>{event.category}</Text></View><Text style={styles.eventState}>{event.status}</Text></View>
              <Text style={styles.eventTitle}>{event.title}</Text>
              <Text style={styles.eventMeta}>{formatDate(event.date)} · {event.time}</Text>
              <Text numberOfLines={1} style={styles.eventMeta}>{event.location}</Text>
              {event.reminderSettings?.enabled && event.reminderSettings.schedules.length ? <Text style={styles.eventReminderInfo}>Reminders · {EVENT_REMINDER_OPTIONS.filter((item) => event.reminderSettings.schedules.includes(item.id)).map((item) => item.label).join(', ')}</Text> : null}
              <View style={styles.eventActions}><ActionButton label="Preview" secondary onPress={() => { setForm({ ...EMPTY_EVENT, ...event, reminderSettings: { enabled: Boolean(event.reminderSettings?.enabled), schedules: event.reminderSettings?.schedules || [] } }); setPreviewFromForm(false); setPreviewOpen(true); }} /><ActionButton label="Edit" secondary onPress={() => openEdit(event)} />{event.status === 'Cancelled' ? <ActionButton label="Restore" secondary onPress={() => restoreCancelledEvent(event)} /> : <><ActionButton label={event.status === 'Archived' ? 'Restore' : 'Archive'} secondary onPress={() => archiveEvent(event)} />{event.status !== 'Archived' ? <ActionButton label="Cancel event" danger secondary onPress={() => cancelEvent(event)} /> : null}</>}<ActionButton label="Delete" danger secondary onPress={() => deleteEvent(event)} /></View>
            </View>
          </View>
        )) : !loading && !loadError ? <View style={styles.emptyState}><Text style={styles.emptyTitle}>No events found</Text><Text style={styles.emptyText}>Add an event or select another status filter.</Text></View> : null}
      </ScrollView>

      <Modal visible={formOpen} animationType="slide" statusBarTranslucent={false} navigationBarTranslucent={false} onRequestClose={closeForm}>
        <KeyboardAvoidingView style={styles.modalScreen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.modalHeader}><View style={styles.headerSpacer} /><Text style={styles.modalTitle}>{editingId ? 'Edit event' : 'Add event'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Cancel and close event form" onPress={closeForm} style={styles.closeModalButton}><Text style={styles.closeModalText}>×</Text></Pressable></View>
          <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <View style={styles.formNotice}><Text style={styles.formNoticeText}>Complete the event details to continue.</Text></View>
            <Text style={styles.label}>Event Title *</Text>
            <TextInput accessibilityLabel="Event title" value={form.title} onChangeText={(value) => updateField('title', value)} placeholder="Enter event title" placeholderTextColor={C.muted} maxLength={100} returnKeyType="next" style={styles.input} />{fieldError('title')}
            <Text style={styles.label}>Description *</Text>
            <TextInput accessibilityLabel="Event description" value={form.description} onChangeText={(value) => updateField('description', value)} placeholder="Describe the event" placeholderTextColor={C.muted} multiline textAlignVertical="top" maxLength={1200} style={[styles.input, styles.multilineInput]} />{fieldError('description')}
            <Text style={styles.label}>Date *</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Choose event date" onPress={() => openPicker('date')} style={styles.pickerField}><Text style={[styles.pickerFieldText, !form.date && styles.placeholderText]}>{form.date ? formatDate(form.date) : 'Select date'}</Text><Text style={styles.pickerGlyph}>▦</Text></Pressable>{fieldError('date')}
            <Text style={styles.label}>Time *</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Choose event time" onPress={() => openPicker('time')} style={styles.pickerField}><Text style={[styles.pickerFieldText, !form.time && styles.placeholderText]}>{form.time || 'Select time'}</Text><Text style={styles.pickerGlyph}>◷</Text></Pressable>{fieldError('time')}
            <Text style={styles.timeZoneHint}>Event time zone: {EVENT_TIME_ZONE}</Text>
            {pickerMode ? (
              <View style={styles.inlinePicker}>
                <DateTimePicker value={pickerMode === 'date' ? dateValue(form.date) : timeValue(form.time)} mode={pickerMode} display="spinner" is24Hour={false} onValueChange={onPickerValueChange} />
                <ActionButton label="Done" onPress={() => setPickerMode(null)} />
              </View>
            ) : null}
            <Text style={styles.label}>Location *</Text>
            <TextInput accessibilityLabel="Event location" value={form.location} onChangeText={(value) => updateField('location', value)} placeholder="Enter venue or meeting point" placeholderTextColor={C.muted} style={styles.input} maxLength={200} returnKeyType="done" />{fieldError('location')}
            <Text style={styles.label}>Category *</Text>
            <View style={styles.categoryList}>{EVENT_CATEGORIES.map((category) => <Pressable key={category} accessibilityRole="button" accessibilityState={{ selected: form.category === category }} onPress={() => updateField('category', category)} style={[styles.categoryOption, form.category === category && styles.categorySelected]}><Text style={[styles.categoryText, form.category === category && styles.categoryTextSelected]}>{category}</Text></Pressable>)}</View>{fieldError('category')}
            <Text style={styles.reminderHeading}>Event Reminder Settings</Text>
            <View style={styles.reminderCard}>
              <View style={styles.reminderToggleRow}>
                <View style={styles.reminderCopy}><Text style={styles.reminderTitle}>Event reminders</Text><Text style={styles.reminderHint}>Schedule reminders on this device for opted-in users</Text></View>
                <Switch accessibilityLabel="Enable event reminders" value={form.reminderSettings.enabled} onValueChange={(enabled) => updateField('reminderSettings', { ...form.reminderSettings, enabled })} trackColor={{ false: '#C9D0C9', true: '#A8C1AE' }} thumbColor={form.reminderSettings.enabled ? C.primary : '#F7F8F6'} />
              </View>
              {form.reminderSettings.enabled ? <View style={styles.reminderOptions}>{EVENT_REMINDER_OPTIONS.map((option) => {
                const selected = form.reminderSettings.schedules.includes(option.id);
                return <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => toggleReminderSchedule(option.id)} style={[styles.reminderOption, selected && styles.reminderOptionSelected]}><Text style={[styles.reminderOptionText, selected && styles.reminderOptionTextSelected]}>{option.label}</Text></Pressable>;
              })}</View> : <Text style={styles.reminderHint}>Turn on reminders to choose when they are sent.</Text>}
            </View>
            {fieldError('reminderSettings')}
            <Text style={styles.previewSectionTitle}>Resident calendar preview</Text>
            <EventPreview event={form} />
          </ScrollView>
          <View style={styles.formFooter}>
            <ActionButton label="Cancel" secondary onPress={closeForm} style={styles.footerButton} />
            <ActionButton label="Full Preview" secondary onPress={() => { if (validate()) { setPickerMode(null); setPreviewFromForm(true); setPreviewOpen(true); } }} style={styles.footerButton} />
            <ActionButton label={saving ? 'Saving…' : 'Save Event'} onPress={() => save('Active')} style={styles.footerButton} />
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={previewOpen} animationType="slide" statusBarTranslucent={false} navigationBarTranslucent={false} onRequestClose={() => setPreviewOpen(false)}>
        <View style={styles.modalScreen}>
          <View style={styles.modalHeader}><Pressable accessibilityRole="button" onPress={() => setPreviewOpen(false)} style={styles.modalCancel}><Text style={styles.modalCancelText}>{previewFromForm ? 'Back to edit' : 'Close preview'}</Text></Pressable><Text style={styles.modalTitle}>Event preview</Text><View style={styles.headerSpacer} /></View>
          <ScrollView contentContainerStyle={styles.previewContent}>
            <Text style={styles.previewHint}>Resident Community Calendar</Text>
            <EventPreview event={form} />
            <Text style={styles.previewDescriptionFull}>{form.description}</Text>
            <Text style={styles.previewLocationLabel}>Location</Text><Text style={styles.previewLocation}>{form.location}</Text>
          </ScrollView>
          <View style={styles.formFooter}>
            {previewFromForm ? <>
              <ActionButton label="Back to edit" secondary onPress={() => setPreviewOpen(false)} style={styles.footerButton} />
              <ActionButton label={saving ? 'Saving…' : 'Save Event'} onPress={() => save('Active')} style={styles.footerButton} />
            </> : <ActionButton label="Close preview" secondary onPress={() => setPreviewOpen(false)} style={styles.footerButton} />}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  header: { minHeight: 76, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border },
  embeddedHeader: { minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border },
  backButton: { ...BUTTON_CONTAINER, width: 46, height: 46, marginRight: 10 },
  backArrow: { color: C.primary, fontSize: 34, lineHeight: 38 },
  headerCopy: { flex: 1 },
  headerTitle: { color: C.primary, fontSize: 19, fontWeight: '700' },
  headerSubtitle: { color: C.muted, fontSize: 12, marginTop: 2 },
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
  cancelledEvent: { borderColor: '#D9B5AE', backgroundColor: '#FFFDFC' },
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
  eventReminderInfo: { color: C.primary, fontSize: 9, lineHeight: 14, fontWeight: '600', marginTop: 4 },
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
  closeModalButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  closeModalText: { color: C.muted, fontSize: 27, lineHeight: 30 },
  formContent: { paddingHorizontal: 18, paddingTop: 15, paddingBottom: 22 },
  formNotice: { backgroundColor: C.sage, padding: 11, marginBottom: 7, borderRadius: 7 },
  formNoticeText: { color: C.text, fontSize: 11, lineHeight: 16 },
  label: { color: C.text, fontSize: 13, fontWeight: '700', marginTop: 14, marginBottom: 6 },
  input: { minHeight: 48, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 9, paddingHorizontal: 12, color: C.text, fontSize: 14 },
  multilineInput: { minHeight: 112, paddingTop: 11, paddingBottom: 11 },
  pickerField: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 9, paddingHorizontal: 12 },
  pickerFieldText: { flex: 1, color: C.text, fontSize: 14 },
  placeholderText: { color: C.muted },
  pickerGlyph: { color: C.primary, fontSize: 18, marginLeft: 10 },
  timeZoneHint: { color: C.muted, fontSize: 10, marginTop: 5 },
  inlinePicker: { alignItems: 'center', marginTop: 10, padding: 10, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 10 },
  previewSectionTitle: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '700', marginTop: 22 },
  errorText: { color: '#8A3B32', fontSize: 10, lineHeight: 15, marginTop: 4 },
  categoryList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryOption: { minHeight: 40, maxWidth: '100%', flexGrow: 1, justifyContent: 'center', alignItems: 'center', borderRadius: 9, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 12, paddingVertical: 8 },
  categorySelected: { borderColor: C.primary, backgroundColor: C.sage },
  categoryText: { color: C.text, fontSize: 10, fontWeight: '600' },
  categoryTextSelected: { color: C.primary, fontWeight: '700' },
  reminderHeading: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '700', marginTop: 22, marginBottom: 8 },
  reminderCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 13, marginTop: 2 },
  reminderToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reminderCopy: { flex: 1, minWidth: 0 },
  reminderTitle: { color: C.text, fontSize: 13, fontWeight: '700' },
  reminderHint: { color: C.muted, fontSize: 11, lineHeight: 16, marginTop: 3 },
  reminderOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 },
  reminderOption: { minHeight: 38, maxWidth: '100%', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10, borderWidth: 1, borderColor: C.border, borderRadius: 8, backgroundColor: C.background },
  reminderOptionSelected: { borderColor: C.primary, backgroundColor: C.sage },
  reminderOptionText: { color: C.text, fontSize: 11, fontWeight: '600' },
  reminderOptionTextSelected: { color: C.primary, fontWeight: '700' },
  eventPreview: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 12, marginTop: 9 },
  previewDateBlock: { width: 48, height: 55, alignItems: 'center', justifyContent: 'center', backgroundColor: C.sage, marginRight: 11 },
  previewMonth: { color: C.primary, fontSize: 10, fontWeight: '700' },
  previewDay: { color: C.primary, fontSize: 21, lineHeight: 25, fontWeight: '700' },
  previewCopy: { flex: 1, minWidth: 0 },
  previewTitle: { color: C.text, fontSize: 14, lineHeight: 19, fontWeight: '700', marginTop: 5 },
  previewMeta: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 3 },
  previewDescription: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 6 },
  previewReminder: { color: C.primary, fontSize: 10, lineHeight: 15, marginTop: 6, fontWeight: '600' },
  chevron: { color: C.primary, fontSize: 25, marginLeft: 5 },
  formFooter: { flexDirection: 'row', gap: 7, paddingHorizontal: 12, paddingTop: 10, paddingBottom: Platform.OS === 'ios' ? 20 : 12, borderTopWidth: 1, borderTopColor: C.border, backgroundColor: C.white },
  footerButton: { flex: 1, minWidth: 0, minHeight: 46, borderRadius: 9, paddingHorizontal: 6 },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  previewContent: { padding: 18, paddingBottom: 28 },
  previewHint: { color: C.muted, fontSize: 11, marginBottom: 4 },
  previewDescriptionFull: { color: C.text, fontSize: 13, lineHeight: 20, marginTop: 16 },
  previewLocationLabel: { color: C.text, fontSize: 12, fontWeight: '700', marginTop: 17 },
  previewLocation: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
});