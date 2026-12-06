import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { BUTTON_CONTAINER, BUTTON_LABEL } from '../styles/buttonLayout';
import { createAdminAnnouncement, deleteAdminAnnouncement, listAdminAnnouncements, setAdminAnnouncementStatus, updateAdminAnnouncement } from '../services/authApi';

import { showAlert } from '../utils/dialogs';
const C = {
  background: '#F7F5EC', white: '#FFFFFF', primary: '#244C3B', text: '#303A35',
  muted: '#5F6A63', border: '#D8DED5', sage: '#DCE8DE', gold: '#B69A5A',
  emergency: '#8A3B32', emergencyBackground: '#F5E8E4',
};

const CATEGORIES = [
  'Emergency Alerts', 'Class Suspensions', 'Health Advisories',
  'Community Activities', 'Clean-up Drives', 'General Announcements',
];
const EVENT_CATEGORIES = ['Health Programs', 'Clean-up Drives', 'Meetings', 'Community Activities', 'Public Announcements'];

const EMPTY_FORM = { title: '', description: '', category: '', date: '', imageUri: '', emergency: false, calendarEvent: false, eventDate: '', eventTime: '', eventLocation: '', eventCategory: '' };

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

function formatDate(value) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

function timeValue(value) {
  const match = value.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  const date = new Date();
  date.setSeconds(0, 0);
  if (match) {
    let hours = Number(match[1]) % 12;
    if (match[3].toUpperCase() === 'PM') hours += 12;
    date.setHours(hours, Number(match[2]), 0, 0);
  } else {
    date.setHours(18, 0, 0, 0);
  }
  return date;
}

function formatTime(value) {
  return value.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
}

function timeInputValue(value) {
  const match = value.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return '';
  let hours = Number(match[1]) % 12;
  if (match[3].toUpperCase() === 'PM') hours += 12;
  return `${String(hours).padStart(2, '0')}:${match[2]}`;
}

function ActionButton({ label, onPress, secondary = false, danger = false, disabled = false }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.actionButton, secondary && styles.secondaryButton, danger && styles.dangerButton, disabled && styles.disabledButton]}>
      <Text style={[styles.actionButtonText, secondary && styles.secondaryButtonText, danger && styles.dangerButtonText]}>{label}</Text>
    </Pressable>
  );
}

function StatusBadge({ status }) {
  const tone = status === 'Published'
    ? { color: C.primary, background: C.sage }
    : status === 'Draft'
      ? { color: '#806521', background: '#F2EBD8' }
      : { color: C.muted, background: '#E9ECE8' };
  return <Text style={[styles.statusBadge, { color: tone.color, backgroundColor: tone.background }]}>{status}</Text>;
}

function AnnouncementPreview({ item }) {
  const emergency = item.emergency || item.category === 'Emergency Alerts';
  return (
    <View style={[styles.previewCard, emergency && styles.emergencyPreview]}>
      {item.imageUri ? <Image source={{ uri: item.imageUri }} style={styles.previewImage} resizeMode="cover" /> : null}
      <View style={styles.previewCardBody}>
        <Text style={[styles.categoryLabel, emergency && styles.emergencyText]}>{item.category || ''}</Text>
        <Text style={styles.previewTitle}>{item.title || ''}</Text>
        <Text style={styles.previewDate}>{item.date || ''}</Text>
        {item.calendarEvent && item.eventTime ? <Text style={styles.previewDate}>{item.eventTime}</Text> : null}
        <Text style={styles.previewDescription}>{item.description || ''}</Text>
      </View>
    </View>
  );
}

export default function AdminAnnouncementsScreen({ onBack, embedded = false, token }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState('All');
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [errors, setErrors] = useState({});
  const [datePickerField, setDatePickerField] = useState(null);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      if (!token) throw new Error('Sign in again to manage announcements.');
      const result = await listAdminAnnouncements(token);
      setItems(Array.isArray(result.announcements) ? result.announcements : []);
    } catch (error) {
      setLoadError(error.message || 'Unable to load announcements.');
    } finally {
      setLoading(false);
    }
  }, [token]);
  useEffect(() => {
    let active = true;
    if (!token) {
      Promise.resolve().then(() => { if (active) { setLoadError('Sign in again to manage announcements.'); setLoading(false); } });
      return () => { active = false; };
    }
    listAdminAnnouncements(token).then((result) => {
      if (active) setItems(Array.isArray(result.announcements) ? result.announcements : []);
    }).catch((error) => {
      if (active) setLoadError(error.message || 'Unable to load announcements.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const visibleItems = useMemo(() => filter === 'All' ? items : items.filter((item) => item.status === filter), [items, filter]);
  const updateForm = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const openDatePicker = (field) => {
    if (Platform.OS === 'web') {
      setDatePickerField(field);
      return;
    }
    const value = dateValue(form[field]);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'date',
        display: 'default',
        onDismiss: () => {},
        onValueChange: (_event, selectedDate) => {
          if (!selectedDate) return;
          updateForm(field, formatDate(selectedDate));
          setErrors((current) => ({ ...current, [field]: undefined }));
        },
      });
    } else {
      setDatePickerField(field);
    }
  };

  const selectDate = (field, selectedDate) => {
    if (!selectedDate) return;
    updateForm(field, formatDate(selectedDate));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const openTimePicker = () => {
    if (Platform.OS === 'web') {
      setDatePickerField('eventTime');
      return;
    }
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: timeValue(form.eventTime),
        mode: 'time',
        display: 'default',
        is24Hour: false,
        onDismiss: () => {},
        onValueChange: (_event, selectedTime) => {
          if (selectedTime) updateForm('eventTime', formatTime(selectedTime));
        },
      });
      return;
    }
    setTimePickerOpen(true);
  };

  const selectTime = (selectedTime) => {
    if (selectedTime) updateForm('eventTime', formatTime(selectedTime));
  };

  const chooseAnnouncementImage = async () => {
    if (imageBusy) return;
    setImageBusy(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        allowsMultipleSelection: false,
        quality: 0.2,
        base64: true,
      });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      const mime = asset?.mimeType || 'image/jpeg';
      if (!asset?.base64 || !['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
        throw new Error('Choose a JPG, PNG, or WebP image.');
      }
      const imageUri = `data:${mime};base64,${asset.base64}`;
      if (imageUri.length > 200_000) {
        throw new Error('This image is too large to save. Choose a smaller image.');
      }
      updateForm('imageUri', imageUri);
    } catch (error) {
      showAlert('Unable to add image', error.message || 'Choose an image and try again.');
    } finally {
      setImageBusy(false);
    }
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (item) => {
    setEditingId(item.id);
    setForm({ ...EMPTY_FORM, title: item.title, description: item.description, category: item.category, date: item.date, imageUri: item.imageUri || '', emergency: Boolean(item.emergency), calendarEvent: Boolean(item.calendarEvent), eventDate: item.eventDate || '', eventTime: item.eventTime || '', eventLocation: item.eventLocation || '', eventCategory: item.eventCategory || '' });
    setErrors({});
    setFormOpen(true);
  };

  const validate = () => {
    const next = {};
    if (!form.title.trim()) next.title = 'Enter an announcement title.';
    if (!form.description.trim()) next.description = 'Enter the announcement details.';
    if (!form.category) next.category = 'Select a category.';
    if (!form.date.trim()) next.date = 'Enter the announcement date.';
    if (form.calendarEvent) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(form.eventDate.trim())) next.eventDate = 'Enter the event date as YYYY-MM-DD.';
      else {
        const [year, month, day] = form.eventDate.trim().split('-').map(Number);
        const parsed = new Date(year, month - 1, day);
        if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) next.eventDate = 'Enter a valid calendar date.';
      }
      if (!/^\d{1,2}:\d{2}\s*[AP]M$/i.test(form.eventTime.trim())) next.eventTime = 'Enter the event time, such as 6:00 PM.';
      if (!form.eventLocation.trim()) next.eventLocation = 'Enter the event location.';
      if (!form.eventCategory) next.eventCategory = 'Select the event category.';
      if (form.description.trim().length > 1200) next.description = 'Event descriptions must be 1,200 characters or fewer.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const save = async (status) => {
    if (!validate()) return;
    const next = { ...form, title: form.title.trim(), description: form.description.trim(), date: form.date.trim(), eventDate: form.eventDate.trim(), eventTime: form.eventTime.trim().replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' '), eventLocation: form.eventLocation.trim(), status };
    try { if(editingId) await updateAdminAnnouncement(token,editingId,next); else await createAdminAnnouncement(token,next); await load(); }
    catch(error){showAlert('Unable to save announcement',error.message||'Please try again.');return;}
    setFormOpen(false);
    setPreviewOpen(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setErrors({});
  };

  const changeStatus = async (id, status) => { try { await setAdminAnnouncementStatus(token,id,status);await load(); } catch(error){showAlert('Unable to update announcement',error.message||'Please try again.');} };
  const archiveItem = (item) => changeStatus(item.id,'Archived');
  const restoreItem = (item) => changeStatus(item.id,item.previousStatus||'Draft');
  const removeItem = async (id) => { try { await deleteAdminAnnouncement(token,id);await load(); } catch(error){showAlert('Unable to delete announcement',error.message||'Please try again.');} };

  const confirmDelete = (item) => showAlert(
    'Delete announcement?',
    'Are you sure you want to delete this announcement?',
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => removeItem(item.id) }],
  );

  const renderFieldError = (key) => errors[key] ? <Text style={styles.errorText}>{errors[key]}</Text> : null;

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={C.primary} />
      {embedded ? <View style={[styles.embeddedHeader,styles.embeddedHeaderRow]}><View><Text style={styles.headerTitle}>Announcements</Text><Text style={styles.headerSubtitle}>Indang, Cavite</Text></View><ActionButton label={loading?'Loading':'Refresh'} secondary onPress={load} /></View> : <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to admin dashboard" onPress={onBack} style={styles.backButton}><Text style={styles.backArrow}>‹</Text></Pressable>
        <View style={styles.headerCopy}><Text style={styles.headerTitle}>Announcement management</Text><Text style={styles.headerSubtitle}>Indang, Cavite</Text></View><ActionButton label={loading?'Loading':'Refresh'} secondary onPress={load} />
      </View>}

      <View style={styles.toolbar}>
        <View style={styles.toolbarHeading}><Text style={styles.sectionTitle}>Announcements</Text></View>
        <ActionButton label="+ Create" onPress={openCreate} />
      </View>

      <ScrollView horizontal style={styles.filterScroll} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {['All', 'Published', 'Draft', 'Archived'].map((value) => (
          <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={[styles.filterChip, filter === value && styles.selectedFilter]}>
            <Text style={[styles.filterText, filter === value && styles.selectedFilterText]}>{value}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView style={styles.listScroll} contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {loading ? <Text style={styles.emptyText}>Loading announcements…</Text> : loadError ? <View style={styles.emptyState}><Text style={styles.emptyTitle}>Unable to load announcements</Text><Text style={styles.emptyText}>{loadError}</Text><ActionButton label="Retry" onPress={load} /></View> : visibleItems.length ? visibleItems.map((item) => (
          <View key={item.id} style={styles.itemCard}>
            <View style={styles.itemTop}><Text numberOfLines={2} style={[styles.itemCategory, (item.emergency || item.category === 'Emergency Alerts') && styles.emergencyText]}>{item.category}</Text><StatusBadge status={item.status} /></View>
            <Text style={styles.itemTitle}>{item.title}</Text>
            <Text style={styles.itemDate}>{item.date}</Text>
              <Text numberOfLines={4} style={styles.itemDescription}>{item.description}</Text>
            {(item.emergency || item.category === 'Emergency Alerts') ? <Text style={styles.emergencyFlag}>Emergency alert</Text> : null}
            {item.calendarEvent ? <Text style={styles.calendarEventBadge}>Also listed in Community Calendar</Text> : null}
            <View style={styles.itemActions}>
              <ActionButton label="Edit" secondary onPress={() => openEdit(item)} />
              {item.status === 'Published' ? <ActionButton label="Unpublish" secondary onPress={() => changeStatus(item.id, 'Draft')} /> : <ActionButton label="Publish" onPress={() => changeStatus(item.id, 'Published')} />}
              {item.status !== 'Archived' ? <ActionButton label="Archive" secondary onPress={() => archiveItem(item)} /> : <ActionButton label="Restore" secondary onPress={() => restoreItem(item)} />}
              <ActionButton label="Delete" danger secondary onPress={() => confirmDelete(item)} />
            </View>
          </View>
        )) : (
          <View style={styles.emptyState}><Text style={styles.emptyTitle}>No announcements found</Text><Text style={styles.emptyText}>Try another status filter or create an announcement.</Text></View>
        )}
      </ScrollView>

      <Modal visible={formOpen} animationType="slide" onRequestClose={() => { setFormOpen(false); setPreviewOpen(false); }}>
        <View style={styles.modalScreen}>
          <View style={styles.modalHeader}><Pressable accessibilityRole="button" onPress={() => { setFormOpen(false); setPreviewOpen(false); }} style={styles.modalClose}><Text style={styles.modalCloseText}>Cancel</Text></Pressable><Text style={styles.modalTitle}>{editingId ? 'Edit announcement' : 'Create announcement'}</Text><View style={styles.modalHeaderSpacer} /></View>
          <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.label}>Title *</Text>
            <TextInput accessibilityLabel="Announcement title" value={form.title} onChangeText={(value) => updateForm('title', value)} placeholder="Enter a clear title" placeholderTextColor="#778078" style={styles.input} maxLength={100} />
            {renderFieldError('title')}

            <Text style={styles.label}>Description *</Text>
            <TextInput accessibilityLabel="Announcement description" value={form.description} onChangeText={(value) => updateForm('description', value)} placeholder="Provide verified information and instructions" placeholderTextColor="#778078" style={[styles.input, styles.multilineInput]} multiline textAlignVertical="top" maxLength={1500} />
            {renderFieldError('description')}

            <Text style={styles.label}>Announcement Type *</Text>
            <View style={styles.categoryGrid}>
              {CATEGORIES.map((category) => <Pressable key={category} accessibilityRole="button" accessibilityState={{ selected: form.category === category }} onPress={() => { updateForm('category', category); setErrors((current) => ({ ...current, category: undefined })); }} style={[styles.categoryOption, form.category === category && styles.categoryOptionSelected]}><Text style={[styles.categoryOptionText, form.category === category && styles.categoryOptionTextSelected]}>{category}</Text></Pressable>)}
            </View>
            {renderFieldError('category')}

            <Text style={styles.label}>Date *</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Announcement date${form.date ? `, ${form.date}` : ''}`} onPress={() => openDatePicker('date')} style={[styles.input, { justifyContent: 'center' }]}>
              {Platform.OS === 'web' && datePickerField === 'date' ? <input aria-label="Announcement date" type="date" value={form.date} onChange={(event) => { updateForm('date', event.target.value); setErrors((current) => ({ ...current, date: undefined })); }} onBlur={() => setDatePickerField(null)} autoFocus style={{ width: '100%', height: '100%', border: 0, padding: 0, background: 'transparent', color: C.text, font: 'inherit' }} /> : <Text style={{ color: form.date ? C.text : '#778078' }}>{form.date || 'Enter announcement date'}</Text>}
            </Pressable>
            {datePickerField === 'date' && Platform.OS !== 'web' ? <DateTimePicker value={dateValue(form.date)} mode="date" display={Platform.OS === 'ios' ? 'compact' : 'default'} onChange={(event, selectedDate) => { setDatePickerField(Platform.OS === 'ios' && event.type !== 'dismissed' ? 'date' : null); selectDate('date', selectedDate); }} /> : null}
            {renderFieldError('date')}

            <View style={styles.calendarEventToggle}>
              <View style={styles.calendarEventCopy}>
                <Text style={styles.checkboxTitle}>Show in Community Calendar</Text>
                <Text style={styles.checkboxHint}>Turn this on for an event. Drafts stay hidden from residents until published.</Text>
              </View>
              <Switch accessibilityLabel="Show announcement in Community Calendar" value={form.calendarEvent} onValueChange={(calendarEvent) => updateForm('calendarEvent', calendarEvent)} trackColor={{ false: '#C9D0C9', true: '#A8C1AE' }} thumbColor={form.calendarEvent ? C.primary : '#F7F8F6'} />
            </View>
            {form.calendarEvent ? <>
              <Text style={styles.label}>Event date * (YYYY-MM-DD)</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Event date${form.eventDate ? `, ${form.eventDate}` : ''}`} onPress={() => openDatePicker('eventDate')} style={[styles.input, { justifyContent: 'center' }]}>
                {Platform.OS === 'web' && datePickerField === 'eventDate' ? <input aria-label="Event date" type="date" value={form.eventDate} onChange={(event) => { updateForm('eventDate', event.target.value); setErrors((current) => ({ ...current, eventDate: undefined })); }} onBlur={() => setDatePickerField(null)} autoFocus style={{ width: '100%', height: '100%', border: 0, padding: 0, background: 'transparent', color: C.text, font: 'inherit' }} /> : <Text style={{ color: form.eventDate ? C.text : '#778078' }}>{form.eventDate || '2027-06-20'}</Text>}
              </Pressable>
              {datePickerField === 'eventDate' && Platform.OS !== 'web' ? <DateTimePicker value={dateValue(form.eventDate)} mode="date" display={Platform.OS === 'ios' ? 'compact' : 'default'} onChange={(event, selectedDate) => { setDatePickerField(Platform.OS === 'ios' && event.type !== 'dismissed' ? 'eventDate' : null); selectDate('eventDate', selectedDate); }} /> : null}
              {renderFieldError('eventDate')}
              <Text style={styles.label}>Event time *</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Event time${form.eventTime ? `, ${form.eventTime}` : ''}`} onPress={openTimePicker} style={[styles.input, { justifyContent: 'center' }]}>
                {Platform.OS === 'web' && datePickerField === 'eventTime' ? <input aria-label="Event time" type="time" lang="en-US" step="60" value={timeInputValue(form.eventTime)} onChange={(event) => { const [hours, minutes] = event.target.value.split(':').map(Number); if (Number.isFinite(hours) && Number.isFinite(minutes)) { const selectedTime = new Date(); selectedTime.setHours(hours, minutes, 0, 0); updateForm('eventTime', formatTime(selectedTime)); } }} onBlur={() => setDatePickerField(null)} autoFocus style={{ width: '100%', height: '100%', border: 0, padding: 0, background: 'transparent', color: C.text, font: 'inherit' }} /> : <Text style={{ color: form.eventTime ? C.text : '#778078' }}>{form.eventTime || '6:00 PM'}</Text>}
              </Pressable>
              {timePickerOpen ? <DateTimePicker value={timeValue(form.eventTime)} mode="time" display="spinner" is24Hour={false} onChange={(event, selectedTime) => { setTimePickerOpen(Platform.OS === 'ios' && event.type !== 'dismissed'); selectTime(selectedTime); }} /> : null}
              {renderFieldError('eventTime')}
              <Text style={styles.label}>Event location *</Text>
              <TextInput accessibilityLabel="Event location" value={form.eventLocation} onChangeText={(value) => updateForm('eventLocation', value)} placeholder="Enter event location" placeholderTextColor="#778078" style={styles.input} maxLength={200} />
              {renderFieldError('eventLocation')}
              <Text style={styles.label}>Calendar Event Type *</Text>
              <View style={styles.categoryGrid}>
                {EVENT_CATEGORIES.map((category) => <Pressable key={category} accessibilityRole="button" accessibilityState={{ selected: form.eventCategory === category }} onPress={() => updateForm('eventCategory', category)} style={[styles.categoryOption, form.eventCategory === category && styles.categoryOptionSelected]}><Text style={[styles.categoryOptionText, form.eventCategory === category && styles.categoryOptionTextSelected]}>{category}</Text></Pressable>)}
              </View>
              {renderFieldError('eventCategory')}
            </> : null}

            <Text style={styles.label}>Upload Image (Optional)</Text>
            {form.imageUri ? <Image accessibilityLabel="Selected announcement image preview" source={{ uri: form.imageUri }} style={styles.uploadImagePreview} resizeMode="cover" /> : null}
            <View style={styles.imageActions}>
              <ActionButton label={imageBusy ? 'Opening gallery…' : form.imageUri ? 'Replace image' : 'Upload image'} secondary disabled={imageBusy} onPress={chooseAnnouncementImage} />
              {form.imageUri ? <ActionButton label="Remove image" danger secondary onPress={() => updateForm('imageUri', '')} /> : null}
            </View>

            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: form.emergency }} onPress={() => updateForm('emergency', !form.emergency)} style={styles.checkboxRow}>
              <View style={[styles.checkbox, form.emergency && styles.checkboxSelected]}>{form.emergency ? <Text style={styles.checkboxTick}>✓</Text> : null}</View>
              <View style={styles.checkboxCopy}><Text style={styles.checkboxTitle}>Mark as Emergency Alert</Text><Text style={styles.checkboxHint}>Highlight this announcement as an urgent notice.</Text></View>
            </Pressable>

            <Text style={styles.sectionTitle}>Resident preview</Text>
            <AnnouncementPreview item={{ ...form, category: form.category || '' }} />

            <View style={styles.formActions}>
              <ActionButton label="Preview full" secondary onPress={() => { if (validate()) setPreviewOpen(true); }} />
              <ActionButton label="Save draft" secondary onPress={() => save('Draft')} />
              <ActionButton label="Publish" onPress={() => save('Published')} />
            </View>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={previewOpen} animationType="slide" onRequestClose={() => setPreviewOpen(false)}>
        <View style={styles.modalScreen}>
          <View style={styles.modalHeader}><Pressable accessibilityRole="button" onPress={() => setPreviewOpen(false)} style={styles.modalClose}><Text style={styles.modalCloseText}>Back to edit</Text></Pressable><Text style={styles.modalTitle}>Announcement preview</Text><View style={styles.modalHeaderSpacer} /></View>
          <ScrollView contentContainerStyle={styles.previewScreenContent}>
            <AnnouncementPreview item={{ ...form, category: form.category || '' }} />
            <View style={styles.formActions}><ActionButton label="Edit" secondary onPress={() => setPreviewOpen(false)} /><ActionButton label="Save draft" secondary onPress={() => save('Draft')} /><ActionButton label="Publish" onPress={() => save('Published')} /></View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  header: { minHeight: 76, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, backgroundColor: C.primary },
  embeddedHeader: { minHeight: 64, justifyContent: 'center', paddingHorizontal: 18, backgroundColor: C.primary },
  embeddedHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { ...BUTTON_CONTAINER, width: 42, height: 46, marginRight: 7 },
  backArrow: { color: C.white, fontSize: 32, lineHeight: 36 },
  headerCopy: { flex: 1 },
  headerTitle: { color: C.white, fontSize: 18, fontWeight: '700' },
  headerSubtitle: { color: '#E1E8E2', fontSize: 12, marginTop: 2 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 17, paddingBottom: 3, gap: 8 },
  toolbarHeading: { flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  sectionTitle: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  filters: { paddingHorizontal: 16, paddingVertical: 7, gap: 7, alignItems: 'center' },
  filterScroll: { height: 48, flexGrow: 0, flexShrink: 0 },
  filterChip: { ...BUTTON_CONTAINER, height: 34, minHeight: 34, flexShrink: 0, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 12 },
  selectedFilter: { backgroundColor: C.primary, borderColor: C.primary },
  filterText: { ...BUTTON_LABEL, color: C.text, fontSize: 11, fontWeight: '600' },
  selectedFilterText: { color: C.white },
  listScroll: { flex: 1 },
  listContent: { paddingHorizontal: 15, paddingTop: 8, paddingBottom: 20 },
  itemCard: { minWidth: 0, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, marginBottom: 11, padding: 12 },
  itemTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  itemCategory: { color: C.primary, fontSize: 11, lineHeight: 15, fontWeight: '700', flex: 1, minWidth: 0 },
  statusBadge: { overflow: 'hidden', fontSize: 9, fontWeight: '700', paddingHorizontal: 7, paddingVertical: 4 },
  itemTitle: { color: C.text, fontSize: 15, lineHeight: 20, fontWeight: '700', marginTop: 8 },
  itemDate: { color: C.muted, fontSize: 11, marginTop: 4 },
  itemDescription: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 8 },
  emergencyText: { color: C.emergency },
  emergencyFlag: { color: C.emergency, fontSize: 10, fontWeight: '700', marginTop: 8 },
  calendarEventBadge: { color: C.primary, fontSize: 10, fontWeight: '700', marginTop: 8 },
  itemActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 11 },
  actionButton: { ...BUTTON_CONTAINER, height: 32, minHeight: 32, backgroundColor: C.primary, borderWidth: 1, borderColor: C.primary, paddingHorizontal: 9 },
  actionButtonText: { ...BUTTON_LABEL, color: C.white, fontSize: 11, fontWeight: '700' },
  secondaryButton: { backgroundColor: C.white, borderColor: C.border },
  secondaryButtonText: { ...BUTTON_LABEL, color: C.primary },
  dangerButton: { borderColor: '#D9B5AE' },
  dangerButtonText: { ...BUTTON_LABEL, color: C.emergency },
  disabledButton: { opacity: 0.5 },
  emptyState: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, alignItems: 'center', padding: 24 },
  emptyTitle: { color: C.text, fontSize: 15, fontWeight: '700' },
  emptyText: { color: C.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 5 },
  modalScreen: { flex: 1, backgroundColor: C.background },
  modalHeader: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border },
  modalClose: { ...BUTTON_CONTAINER, minWidth: 72, minHeight: 42 },
  modalCloseText: { ...BUTTON_LABEL, color: C.primary, fontSize: 12, fontWeight: '700' },
  modalTitle: { color: C.text, fontSize: 16, fontWeight: '700', textAlign: 'center', flex: 1 },
  modalHeaderSpacer: { minWidth: 72 },
  formContent: { padding: 16, paddingBottom: 32 },
  label: { color: C.text, fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 12 },
  input: { minHeight: 46, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 11, color: C.text, fontSize: 13 },
  multilineInput: { minHeight: 110, paddingTop: 10 },
  errorText: { color: C.emergency, fontSize: 11, marginTop: 4 },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  categoryOption: { minHeight: 38, justifyContent: 'center', borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 9, maxWidth: '100%' },
  categoryOptionSelected: { borderColor: C.primary, backgroundColor: C.sage },
  categoryOptionText: { color: C.text, fontSize: 10, fontWeight: '600' },
  categoryOptionTextSelected: { color: C.primary },
  uploadImagePreview: { width: '100%', height: 145, backgroundColor: C.sage, marginBottom: 8 },
  imageActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  checkboxRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 11, marginTop: 18, marginBottom: 18 },
  checkbox: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.muted, backgroundColor: C.white },
  checkboxSelected: { backgroundColor: C.emergency, borderColor: C.emergency },
  checkboxTick: { color: C.white, fontSize: 13, fontWeight: '700' },
  checkboxCopy: { flex: 1 },
  checkboxTitle: { color: C.text, fontSize: 12, fontWeight: '700' },
  checkboxHint: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 3 },
  calendarEventToggle: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 11, marginTop: 18 },
  calendarEventCopy: { flex: 1 },
  previewCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, marginTop: 9 },
  emergencyPreview: { borderColor: '#D7A8A0' },
  emergencyBanner: { backgroundColor: C.emergency, paddingHorizontal: 11, paddingVertical: 7 },
  emergencyBannerText: { color: C.white, fontSize: 9, fontWeight: '700', letterSpacing: 0.3 },
  previewImage: { width: '100%', height: 145, backgroundColor: C.sage },
  previewCardBody: { padding: 13 },
  categoryLabel: { color: C.primary, fontSize: 10, fontWeight: '700' },
  previewTitle: { color: C.text, fontSize: 17, lineHeight: 22, fontWeight: '700', marginTop: 6 },
  previewDate: { color: C.muted, fontSize: 10, marginTop: 4 },
  previewDescription: { color: C.text, fontSize: 12, lineHeight: 18, marginTop: 11 },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  previewScreenContent: { padding: 16, paddingBottom: 32 },
});