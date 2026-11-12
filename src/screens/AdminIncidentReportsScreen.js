import { useMemo, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { BUTTON_CONTAINER, BUTTON_LABEL } from '../styles/buttonLayout';

const C = {
  background: '#F7F5EC', white: '#FFFFFF', primary: '#244C3B', text: '#303A35',
  muted: '#5F6A63', border: '#D8DED5', sage: '#DCE8DE', gold: '#B69A5A',
  red: '#8A3B32', redBackground: '#F5E8E4',
};

const CATEGORIES = ['Fire', 'Accident', 'Theft', 'Medical Emergency', 'Flood', 'Other'];
const STATUSES = ['New', 'Under Review', 'In Progress', 'Resolved'];

const SAMPLE_REPORTS = [
  {
    id: 'sample-report-001', category: 'Flood', title: 'Sample drainage concern',
    description: 'Sample report description: water collects near the roadside after rain. This example does not describe a real report.',
    date: 'Sample date · November 12, 2026', time: 'Sample time · 4:15 PM',
    location: 'Sample manually entered location, Indang, Cavite',
    directions: 'Sample nearby landmark: community road corner', imageUri: '',
    status: 'New', notes: '',
  },
  {
    id: 'sample-report-002', category: 'Accident', title: 'Sample road hazard',
    description: 'Sample report description: a road hazard was noticed along a local route. No real incident is represented.',
    date: 'Sample date · November 11, 2026', time: 'Sample time · 10:30 AM',
    location: 'Sample manually entered location, Indang, Cavite',
    directions: 'Sample directions: beside a local waiting shed',
    imageUri: 'https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=900&q=80',
    status: 'Under Review', notes: 'Sample internal note: confirm the location details.',
  },
  {
    id: 'sample-report-003', category: 'Other', title: 'Sample streetlight concern',
    description: 'Sample report description: one streetlight may need inspection. This item is illustrative UI data only.',
    date: 'Sample date · November 10, 2026', time: 'Sample time · 7:00 PM',
    location: 'Sample manually entered location, Indang, Cavite', directions: '', imageUri: '',
    status: 'Resolved', notes: 'Sample internal note: example resolution note for preview.',
  },
];

function StatusBadge({ status }) {
  const tones = {
    New: { color: '#806521', background: '#F2EBD8' },
    'Under Review': { color: C.primary, background: C.sage },
    'In Progress': { color: '#355A75', background: '#E5EDF2' },
    Resolved: { color: C.muted, background: '#E9ECE8' },
  };
  const tone = tones[status] || tones.New;
  return <Text style={[styles.statusBadge, { color: tone.color, backgroundColor: tone.background }]}>{status}</Text>;
}

function FilterSelect({ label, value, values, onChange }) {
  return (
    <View style={styles.filterGroup}>
      <Text style={styles.filterLabel}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterOptions}>
        {values.map((item) => (
          <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: value === item }} onPress={() => onChange(item)} style={[styles.filterChip, value === item && styles.filterSelected]}>
            <Text style={[styles.filterText, value === item && styles.filterTextSelected]}>{item}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

export default function AdminIncidentReportsScreen({ onBack, embedded = false }) {
  const [reports, setReports] = useState(SAMPLE_REPORTS);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedId, setSelectedId] = useState(null);
  const [noteDraft, setNoteDraft] = useState('');

  const filteredReports = useMemo(() => reports.filter((report) =>
    (categoryFilter === 'All' || report.category === categoryFilter)
    && (statusFilter === 'All' || report.status === statusFilter),
  ), [reports, categoryFilter, statusFilter]);
  const selectedReport = reports.find((report) => report.id === selectedId) || null;

  const openReport = (report) => {
    setSelectedId(report.id);
    setNoteDraft(report.notes);
  };
  const updateStatus = (status) => {
    if (!selectedReport) return;
    setReports((current) => current.map((report) => report.id === selectedReport.id ? { ...report, status } : report));
  };
  const saveNote = () => {
    if (!selectedReport) return;
    setReports((current) => current.map((report) => report.id === selectedReport.id ? { ...report, notes: noteDraft.trim() } : report));
  };

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={C.primary} />
      {embedded ? <View style={styles.embeddedHeader}><Text style={styles.headerTitle}>Incident reports</Text><Text style={styles.headerSubtitle}>Admin preview · Indang, Cavite</Text></View> : <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to admin dashboard" onPress={onBack} style={styles.backButton}><Text style={styles.backArrow}>‹</Text></Pressable>
        <View style={styles.headerCopy}><Text style={styles.headerTitle}>Incident report management</Text><Text style={styles.headerSubtitle}>Indang, Cavite · Admin preview</Text></View>
      </View>}

      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>Sample reports only</Text>
        <Text style={styles.noticeText}>These examples are not submitted by real residents. Status changes and internal notes stay in local screen state; no backend is connected.</Text>
      </View>

      <View style={styles.filterPanel}>
        <FilterSelect label="Category" value={categoryFilter} values={['All', ...CATEGORIES]} onChange={setCategoryFilter} />
        <FilterSelect label="Status" value={statusFilter} values={['All', ...STATUSES]} onChange={setStatusFilter} />
      </View>

      <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.resultCount}>{filteredReports.length} sample {filteredReports.length === 1 ? 'report' : 'reports'}</Text>
        {filteredReports.length ? filteredReports.map((report) => (
          <Pressable key={report.id} accessibilityRole="button" onPress={() => openReport(report)} style={[styles.reportCard, report.category === 'Fire' || report.category === 'Medical Emergency' ? styles.urgentCard : null]}>
            <View style={styles.reportCardTop}><Text style={styles.categoryLabel}>{report.category}</Text><StatusBadge status={report.status} /></View>
            <Text style={styles.reportTitle}>{report.title}</Text>
            <Text style={styles.reportDate}>{report.date} · {report.time}</Text>
            <Text numberOfLines={2} style={styles.reportDescription}>{report.description}</Text>
            <Text style={styles.reportLocation}>Location: {report.location}</Text>
            {report.imageUri ? <View style={styles.imageIndicator}><Text style={styles.imageIndicatorText}>Image attachment included</Text></View> : null}
            <Text style={styles.viewDetails}>Review sample report ›</Text>
          </Pressable>
        )) : (
          <View style={styles.emptyState}><Text style={styles.emptyTitle}>No matching reports</Text><Text style={styles.emptyText}>Change the category or status filter to view sample reports.</Text></View>
        )}
      </ScrollView>

      <Modal visible={Boolean(selectedReport)} animationType="slide" onRequestClose={() => setSelectedId(null)}>
        <View style={styles.detailScreen}>
          <View style={styles.detailHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close report details" onPress={() => setSelectedId(null)} style={styles.detailBack}><Text style={styles.detailBackText}>‹ Reports</Text></Pressable>
            <Text style={styles.detailHeaderTitle}>Report details</Text>
            <View style={styles.detailHeaderSpacer} />
          </View>
          {selectedReport ? (
            <ScrollView contentContainerStyle={styles.detailContent} keyboardShouldPersistTaps="handled">
              <View style={styles.detailTop}><Text style={styles.categoryLabel}>{selectedReport.category}</Text><StatusBadge status={selectedReport.status} /></View>
              <Text style={styles.detailTitle}>{selectedReport.title}</Text>
              <Text style={styles.detailDate}>{selectedReport.date} · {selectedReport.time}</Text>

              <Text style={styles.sectionTitle}>Description</Text>
              <View style={styles.infoCard}><Text style={styles.bodyText}>{selectedReport.description}</Text></View>

              <Text style={styles.sectionTitle}>Manually entered location</Text>
              <View style={styles.infoCard}>
                <Text style={styles.infoLabel}>Address</Text><Text style={styles.bodyText}>{selectedReport.location}</Text>
                <Text style={[styles.infoLabel, styles.secondInfoLabel]}>Directions / nearby landmark</Text><Text style={styles.bodyText}>{selectedReport.directions || 'Not provided in this sample'}</Text>
                <Text style={styles.locationNote}>No automatic GPS tracking is used in this admin preview.</Text>
              </View>

              <Text style={styles.sectionTitle}>Photo attachment</Text>
              {selectedReport.imageUri ? (
                <Image source={{ uri: selectedReport.imageUri }} style={styles.attachmentImage} resizeMode="cover" accessibilityLabel="Sample report image preview" />
              ) : (
                <View style={styles.noImage}><Text style={styles.noImageTitle}>No image attached</Text><Text style={styles.noImageText}>This sample report has no photo preview.</Text></View>
              )}

              <Text style={styles.sectionTitle}>Internal administrative notes</Text>
              <Text style={styles.internalHint}>Notes are visible only in this local preview. They are not sent to residents.</Text>
              <TextInput accessibilityLabel="Internal administrative notes" value={noteDraft} onChangeText={setNoteDraft} placeholder="Add an internal note" placeholderTextColor={C.muted} multiline textAlignVertical="top" style={styles.notesInput} />
              <Pressable accessibilityRole="button" onPress={saveNote} style={styles.saveNoteButton}><Text style={styles.saveNoteText}>Save note locally</Text></Pressable>

              <Text style={styles.sectionTitle}>Update status</Text>
              <View style={styles.statusActions}>
                {STATUSES.map((status) => <Pressable key={status} accessibilityRole="button" accessibilityState={{ selected: selectedReport.status === status }} onPress={() => updateStatus(status)} style={[styles.statusAction, selectedReport.status === status && styles.statusActionSelected, status === 'Resolved' && styles.resolveAction]}><Text style={[styles.statusActionText, selectedReport.status === status && styles.statusActionTextSelected, status === 'Resolved' && selectedReport.status !== status && styles.resolveText]}>{status === 'Resolved' ? 'Mark Resolved' : status}</Text></Pressable>)}
              </View>
              <View style={styles.bottomNotice}><Text style={styles.bottomNoticeText}>Sample frontend workflow only. Updates are not permanently saved and do not notify or contact residents.</Text></View>
            </ScrollView>
          ) : null}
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
  filterPanel: { paddingTop: 9, paddingBottom: 2 },
  filterGroup: { marginTop: 7 },
  filterLabel: { color: C.text, fontSize: 11, fontWeight: '700', paddingHorizontal: 16, marginBottom: 6 },
  filterOptions: { paddingHorizontal: 16, gap: 7 },
  filterChip: { ...BUTTON_CONTAINER, flexShrink: 0, minHeight: 34, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 10 },
  filterSelected: { backgroundColor: C.primary, borderColor: C.primary },
  filterText: { ...BUTTON_LABEL, color: C.text, fontSize: 10, fontWeight: '600' },
  filterTextSelected: { color: C.white },
  listContent: { paddingHorizontal: 15, paddingTop: 10, paddingBottom: 28 },
  resultCount: { color: C.muted, fontSize: 11, marginBottom: 8 },
  reportCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 13, marginBottom: 10 },
  urgentCard: { borderLeftWidth: 4, borderLeftColor: C.red },
  reportCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  categoryLabel: { color: C.primary, fontSize: 11, fontWeight: '700' },
  statusBadge: { overflow: 'hidden', fontSize: 9, fontWeight: '700', paddingHorizontal: 7, paddingVertical: 4 },
  reportTitle: { color: C.text, fontSize: 15, lineHeight: 20, fontWeight: '700', marginTop: 8 },
  reportDate: { color: C.muted, fontSize: 10, marginTop: 4 },
  reportDescription: { color: C.text, fontSize: 11, lineHeight: 17, marginTop: 8 },
  reportLocation: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 7 },
  imageIndicator: { alignSelf: 'flex-start', backgroundColor: C.sage, paddingHorizontal: 7, paddingVertical: 4, marginTop: 7 },
  imageIndicatorText: { color: C.primary, fontSize: 9, fontWeight: '700' },
  viewDetails: { color: C.primary, fontSize: 11, fontWeight: '700', marginTop: 11 },
  emptyState: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, alignItems: 'center', padding: 23, marginTop: 10 },
  emptyTitle: { color: C.text, fontSize: 14, fontWeight: '700' },
  emptyText: { color: C.muted, fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 5 },
  detailScreen: { flex: 1, backgroundColor: C.background },
  detailHeader: { minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border },
  detailBack: { minWidth: 78, minHeight: 44, justifyContent: 'center' },
  detailBackText: { color: C.primary, fontSize: 12, fontWeight: '700' },
  detailHeaderTitle: { color: C.text, fontSize: 16, fontWeight: '700', flex: 1, textAlign: 'center' },
  detailHeaderSpacer: { minWidth: 78 },
  detailContent: { padding: 16, paddingBottom: 32 },
  detailTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  detailTitle: { color: C.text, fontSize: 21, lineHeight: 27, fontWeight: '700', marginTop: 9 },
  detailDate: { color: C.muted, fontSize: 11, marginTop: 5 },
  sectionTitle: { color: C.text, fontSize: 14, fontWeight: '700', marginTop: 19, marginBottom: 7 },
  infoCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 12 },
  infoLabel: { color: C.muted, fontSize: 10, fontWeight: '700', marginBottom: 4 },
  secondInfoLabel: { marginTop: 12 },
  bodyText: { color: C.text, fontSize: 12, lineHeight: 19 },
  locationNote: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 12 },
  attachmentImage: { width: '100%', height: 210, backgroundColor: C.sage },
  noImage: { minHeight: 72, justifyContent: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 12 },
  noImageTitle: { color: C.text, fontSize: 11, fontWeight: '700' },
  noImageText: { color: C.muted, fontSize: 10, marginTop: 3 },
  internalHint: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: -2, marginBottom: 7 },
  notesInput: { minHeight: 88, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 10, color: C.text, fontSize: 12 },
  saveNoteButton: { ...BUTTON_CONTAINER, minHeight: 40, borderWidth: 1, borderColor: C.primary, backgroundColor: C.sage, marginTop: 7 },
  saveNoteText: { ...BUTTON_LABEL, color: C.primary, fontSize: 11, fontWeight: '700' },
  statusActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  statusAction: { ...BUTTON_CONTAINER, flexShrink: 0, minHeight: 39, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 9 },
  statusActionSelected: { backgroundColor: C.primary, borderColor: C.primary },
  statusActionText: { ...BUTTON_LABEL, color: C.text, fontSize: 10, fontWeight: '600' },
  statusActionTextSelected: { color: C.white },
  resolveAction: { borderColor: '#B7CDBD' },
  resolveText: { color: C.primary },
  bottomNotice: { backgroundColor: C.redBackground, borderLeftWidth: 3, borderLeftColor: C.red, padding: 10, marginTop: 18 },
  bottomNoticeText: { color: C.red, fontSize: 10, lineHeight: 15 },
});
