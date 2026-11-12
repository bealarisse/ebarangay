import { useMemo, useState } from 'react';
import { Alert, Image, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { BUTTON_CONTAINER, BUTTON_LABEL } from '../styles/buttonLayout';

const C = {
  background: '#F7F5EC', white: '#FFFFFF', primary: '#244C3B', text: '#303A35',
  muted: '#5F6A63', border: '#D8DED5', sage: '#DCE8DE', gold: '#B69A5A',
  emergency: '#8A3B32', emergencyBackground: '#F5E8E4',
};

const CATEGORIES = [
  'Emergency Alerts', 'Class Suspensions', 'Health Advisories',
  'Community Activities', 'Clean-up Drives', 'General Announcements',
];

const SAMPLE_ANNOUNCEMENTS = [
  { id: 'sample-ann-01', title: 'Sample community health advisory', description: 'Example notice content for the management preview. Confirm real guidance with the appropriate health office.', category: 'Health Advisories', date: 'November 18, 2026', status: 'Published', emergency: false },
  { id: 'sample-ann-02', title: 'Sample cleanup drive notice', description: 'This example activity is not scheduled. Replace with verified information before publishing.', category: 'Clean-up Drives', date: 'November 28, 2026', status: 'Draft', emergency: false },
  { id: 'sample-ann-03', title: 'Sample emergency alert', description: 'Placeholder emergency alert. This is not an active incident or safety instruction.', category: 'Emergency Alerts', date: 'November 16, 2026', status: 'Archived', emergency: true },
];

const EMPTY_FORM = { title: '', description: '', category: '', date: '', imageUri: '', emergency: false };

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
      {emergency ? <View style={styles.emergencyBanner}><Text style={styles.emergencyBannerText}>SAMPLE EMERGENCY ALERT · NOT ACTIVE</Text></View> : null}
      {item.imageUri ? <Image source={{ uri: item.imageUri }} style={styles.previewImage} resizeMode="cover" /> : null}
      <View style={styles.previewCardBody}>
        <Text style={[styles.categoryLabel, emergency && styles.emergencyText]}>{item.category || 'Category'}</Text>
        <Text style={styles.previewTitle}>{item.title || 'Announcement title'}</Text>
        <Text style={styles.previewDate}>{item.date || 'Date'}</Text>
        <Text style={styles.previewDescription}>{item.description || 'Announcement description will appear here.'}</Text>
        <Text style={styles.previewSample}>Sample content preview only</Text>
      </View>
    </View>
  );
}

export default function AdminAnnouncementsScreen({ onBack, embedded = false }) {
  const [items, setItems] = useState(SAMPLE_ANNOUNCEMENTS);
  const [filter, setFilter] = useState('All');
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [errors, setErrors] = useState({});

  const visibleItems = useMemo(() => filter === 'All' ? items : items.filter((item) => item.status === filter), [items, filter]);
  const updateForm = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (item) => {
    setEditingId(item.id);
    setForm({ title: item.title, description: item.description, category: item.category, date: item.date, imageUri: item.imageUri || '', emergency: Boolean(item.emergency) });
    setErrors({});
    setFormOpen(true);
  };

  const validate = () => {
    const next = {};
    if (!form.title.trim()) next.title = 'Enter an announcement title.';
    if (!form.description.trim()) next.description = 'Enter the announcement details.';
    if (!form.category) next.category = 'Select a category.';
    if (!form.date.trim()) next.date = 'Enter the announcement date.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const save = (status) => {
    if (!validate()) return;
    const next = { ...form, title: form.title.trim(), description: form.description.trim(), date: form.date.trim(), status };
    if (editingId) {
      setItems((current) => current.map((item) => item.id === editingId ? { ...item, ...next } : item));
    } else {
      setItems((current) => [{ id: `local-${Date.now()}`, ...next }, ...current]);
    }
    setFormOpen(false);
    setPreviewOpen(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setErrors({});
  };

  const changeStatus = (id, status) => setItems((current) => current.map((item) => item.id === id ? { ...item, status } : item));
  const removeItem = (id) => setItems((current) => current.filter((item) => item.id !== id));

  const confirmDelete = (item) => Alert.alert(
    'Delete sample announcement?',
    'This removes the item from this local preview only. No backend record will be deleted.',
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => removeItem(item.id) }],
  );

  const renderFieldError = (key) => errors[key] ? <Text style={styles.errorText}>{errors[key]}</Text> : null;

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={C.primary} />
      {embedded ? <View style={styles.embeddedHeader}><Text style={styles.headerTitle}>Announcements</Text><Text style={styles.headerSubtitle}>Admin preview · Indang, Cavite</Text></View> : <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to admin dashboard" onPress={onBack} style={styles.backButton}><Text style={styles.backArrow}>‹</Text></Pressable>
        <View style={styles.headerCopy}><Text style={styles.headerTitle}>Announcement management</Text><Text style={styles.headerSubtitle}>Indang, Cavite · Admin preview</Text></View>
      </View>}

      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>Frontend preview only</Text>
        <Text style={styles.noticeText}>Announcements and actions use sample data and local screen state. Changes are not saved to a backend and no resident notifications are sent.</Text>
      </View>

      <View style={styles.toolbar}>
        <Text style={styles.sectionTitle}>Announcements <Text style={styles.sampleTag}>SAMPLE DATA</Text></Text>
        <ActionButton label="+ Create" onPress={openCreate} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {['All', 'Published', 'Draft', 'Archived'].map((value) => (
          <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={[styles.filterChip, filter === value && styles.selectedFilter]}>
            <Text style={[styles.filterText, filter === value && styles.selectedFilterText]}>{value}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled">
        {visibleItems.length ? visibleItems.map((item) => (
          <View key={item.id} style={styles.itemCard}>
            <View style={styles.itemTop}><Text style={[styles.itemCategory, (item.emergency || item.category === 'Emergency Alerts') && styles.emergencyText]}>{item.category}</Text><StatusBadge status={item.status} /></View>
            <Text style={styles.itemTitle}>{item.title}</Text>
            <Text style={styles.itemDate}>{item.date}</Text>
            <Text numberOfLines={3} style={styles.itemDescription}>{item.description}</Text>
            {(item.emergency || item.category === 'Emergency Alerts') ? <Text style={styles.emergencyFlag}>Emergency alert · sample only</Text> : null}
            <View style={styles.itemActions}>
              <ActionButton label="Edit" secondary onPress={() => openEdit(item)} />
              {item.status === 'Published' ? <ActionButton label="Unpublish" secondary onPress={() => changeStatus(item.id, 'Draft')} /> : <ActionButton label="Publish" onPress={() => changeStatus(item.id, 'Published')} />}
              {item.status !== 'Archived' ? <ActionButton label="Archive" secondary onPress={() => changeStatus(item.id, 'Archived')} /> : <ActionButton label="Restore" secondary onPress={() => changeStatus(item.id, 'Draft')} />}
              <ActionButton label="Delete" danger secondary onPress={() => confirmDelete(item)} />
            </View>
          </View>
        )) : (
          <View style={styles.emptyState}><Text style={styles.emptyTitle}>No announcements here</Text><Text style={styles.emptyText}>Create a sample announcement or choose another status filter.</Text></View>
        )}
      </ScrollView>

      <Modal visible={formOpen} animationType="slide" onRequestClose={() => { setFormOpen(false); setPreviewOpen(false); }}>
        <View style={styles.modalScreen}>
          <View style={styles.modalHeader}><Pressable accessibilityRole="button" onPress={() => { setFormOpen(false); setPreviewOpen(false); }} style={styles.modalClose}><Text style={styles.modalCloseText}>Cancel</Text></Pressable><Text style={styles.modalTitle}>{editingId ? 'Edit announcement' : 'Create announcement'}</Text><View style={styles.modalHeaderSpacer} /></View>
          <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
            <View style={styles.inlineNotice}><Text style={styles.inlineNoticeText}>Sample content only. Publishing is a local preview state and does not reach residents.</Text></View>
            <Text style={styles.label}>Title *</Text>
            <TextInput accessibilityLabel="Announcement title" value={form.title} onChangeText={(value) => updateForm('title', value)} placeholder="Enter a clear title" placeholderTextColor="#778078" style={styles.input} maxLength={100} />
            {renderFieldError('title')}

            <Text style={styles.label}>Description *</Text>
            <TextInput accessibilityLabel="Announcement description" value={form.description} onChangeText={(value) => updateForm('description', value)} placeholder="Provide verified information and instructions" placeholderTextColor="#778078" style={[styles.input, styles.multilineInput]} multiline textAlignVertical="top" maxLength={1500} />
            {renderFieldError('description')}

            <Text style={styles.label}>Category *</Text>
            <View style={styles.categoryGrid}>
              {CATEGORIES.map((category) => <Pressable key={category} accessibilityRole="button" accessibilityState={{ selected: form.category === category }} onPress={() => { updateForm('category', category); setErrors((current) => ({ ...current, category: undefined })); }} style={[styles.categoryOption, form.category === category && styles.categoryOptionSelected]}><Text style={[styles.categoryOptionText, form.category === category && styles.categoryOptionTextSelected]}>{category}</Text></Pressable>)}
            </View>
            {renderFieldError('category')}

            <Text style={styles.label}>Date *</Text>
            <TextInput accessibilityLabel="Announcement date" value={form.date} onChangeText={(value) => updateForm('date', value)} placeholder="For example: November 20, 2026" placeholderTextColor="#778078" style={styles.input} />
            {renderFieldError('date')}

            <Text style={styles.label}>Optional image URI</Text>
            <TextInput accessibilityLabel="Optional image URI" value={form.imageUri} onChangeText={(value) => updateForm('imageUri', value)} placeholder="Paste a local or approved image URI" placeholderTextColor="#778078" style={styles.input} autoCapitalize="none" />
            <Text style={styles.helperText}>No image picker or upload is connected. Provide a local preview URI only.</Text>

            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: form.emergency }} onPress={() => updateForm('emergency', !form.emergency)} style={styles.checkboxRow}>
              <View style={[styles.checkbox, form.emergency && styles.checkboxSelected]}>{form.emergency ? <Text style={styles.checkboxTick}>✓</Text> : null}</View>
              <View style={styles.checkboxCopy}><Text style={styles.checkboxTitle}>Mark as Emergency Alert</Text><Text style={styles.checkboxHint}>Use only for a verified urgent notice. Selecting Emergency Alerts category also highlights the preview.</Text></View>
            </Pressable>

            <Text style={styles.sectionTitle}>Resident preview</Text>
            <AnnouncementPreview item={{ ...form, category: form.category || 'Category' }} />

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
            <Text style={styles.previewScreenHint}>This is how the sample notice may appear to residents.</Text>
            <AnnouncementPreview item={{ ...form, category: form.category || 'Category' }} />
            <View style={styles.inlineNotice}><Text style={styles.inlineNoticeText}>Preview only. Nothing is published or sent from this screen.</Text></View>
            <View style={styles.formActions}><ActionButton label="Edit" secondary onPress={() => setPreviewOpen(false)} /><ActionButton label="Save draft" secondary onPress={() => save('Draft')} /><ActionButton label="Publish sample" onPress={() => save('Published')} /></View>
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
  backButton: { ...BUTTON_CONTAINER, width: 42, height: 46, marginRight: 7 },
  backArrow: { color: C.white, fontSize: 32, lineHeight: 36 },
  headerCopy: { flex: 1 },
  headerTitle: { color: C.white, fontSize: 18, fontWeight: '700' },
  headerSubtitle: { color: '#E1E8E2', fontSize: 12, marginTop: 2 },
  notice: { backgroundColor: C.sage, borderLeftWidth: 4, borderLeftColor: C.gold, padding: 12, marginHorizontal: 15, marginTop: 13 },
  noticeTitle: { color: C.primary, fontSize: 12, fontWeight: '700' },
  noticeText: { color: C.text, fontSize: 11, lineHeight: 16, marginTop: 3 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 17, paddingBottom: 3 },
  sectionTitle: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  sampleTag: { color: '#806521', backgroundColor: '#F2EBD8', fontSize: 8, paddingHorizontal: 5, paddingVertical: 3 },
  filters: { paddingHorizontal: 16, paddingVertical: 10, gap: 7 },
  filterChip: { ...BUTTON_CONTAINER, flexShrink: 0, minHeight: 35, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 12 },
  selectedFilter: { backgroundColor: C.primary, borderColor: C.primary },
  filterText: { ...BUTTON_LABEL, color: C.text, fontSize: 11, fontWeight: '600' },
  selectedFilterText: { color: C.white },
  listContent: { paddingHorizontal: 15, paddingBottom: 28 },
  itemCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, marginBottom: 11, padding: 13 },
  itemTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  itemCategory: { color: C.primary, fontSize: 11, fontWeight: '700', flex: 1 },
  statusBadge: { overflow: 'hidden', fontSize: 9, fontWeight: '700', paddingHorizontal: 7, paddingVertical: 4 },
  itemTitle: { color: C.text, fontSize: 15, lineHeight: 20, fontWeight: '700', marginTop: 8 },
  itemDate: { color: C.muted, fontSize: 11, marginTop: 4 },
  itemDescription: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 8 },
  emergencyText: { color: C.emergency },
  emergencyFlag: { color: C.emergency, fontSize: 10, fontWeight: '700', marginTop: 8 },
  itemActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 12 },
  actionButton: { ...BUTTON_CONTAINER, minHeight: 38, backgroundColor: C.primary, borderWidth: 1, borderColor: C.primary, paddingHorizontal: 11 },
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
  inlineNotice: { backgroundColor: '#F2EBD8', borderLeftWidth: 3, borderLeftColor: C.gold, padding: 10, marginBottom: 14 },
  inlineNoticeText: { color: C.text, fontSize: 11, lineHeight: 16 },
  label: { color: C.text, fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 12 },
  input: { minHeight: 46, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 11, color: C.text, fontSize: 13 },
  multilineInput: { minHeight: 110, paddingTop: 10 },
  errorText: { color: C.emergency, fontSize: 11, marginTop: 4 },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  categoryOption: { minHeight: 38, justifyContent: 'center', borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 9, maxWidth: '100%' },
  categoryOptionSelected: { borderColor: C.primary, backgroundColor: C.sage },
  categoryOptionText: { color: C.text, fontSize: 10, fontWeight: '600' },
  categoryOptionTextSelected: { color: C.primary },
  helperText: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 5 },
  checkboxRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 11, marginTop: 18, marginBottom: 18 },
  checkbox: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.muted, backgroundColor: C.white },
  checkboxSelected: { backgroundColor: C.emergency, borderColor: C.emergency },
  checkboxTick: { color: C.white, fontSize: 13, fontWeight: '700' },
  checkboxCopy: { flex: 1 },
  checkboxTitle: { color: C.text, fontSize: 12, fontWeight: '700' },
  checkboxHint: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 3 },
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
  previewSample: { color: C.primary, fontSize: 9, fontWeight: '700', marginTop: 12 },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  previewScreenContent: { padding: 16, paddingBottom: 32 },
  previewScreenHint: { color: C.muted, fontSize: 12, marginBottom: 4 },
});
