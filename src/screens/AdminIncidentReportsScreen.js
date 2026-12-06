import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { BUTTON_CONTAINER, BUTTON_LABEL } from '../styles/buttonLayout';
import { getIncidentAttachment, listIncidentReports, updateAdminIncidentReport } from '../services/authApi';
import { formatPhilippineDateTime } from '../utils/validation';

import { showAlert } from '../utils/dialogs';
const C = {
  background: '#F7F5EC', white: '#FFFFFF', primary: '#244C3B', text: '#303A35',
  muted: '#5F6A63', border: '#D8DED5', sage: '#DCE8DE', gold: '#B69A5A',
  red: '#8A3B32', redBackground: '#F5E8E4',
};

const CATEGORIES = ['Fire', 'Accident', 'Theft', 'Medical Emergency', 'Flood', 'Other'];
const STATUSES = ['New', 'Under Review', 'In Progress', 'Resolved'];

const INITIAL_REPORTS = [];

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

function formatPhilippineTimestamp(timestamp) {
  return timestamp?formatPhilippineDateTime(timestamp):'Not provided';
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

export default function AdminIncidentReportsScreen({ onBack, embedded = false, token }) {
  const [reports, setReports] = useState(INITIAL_REPORTS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedId, setSelectedId] = useState(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [attachmentLoading, setAttachmentLoading] = useState(false);

  const loadReports=useCallback(async()=>{setLoading(true);setLoadError('');if(!token){setLoading(false);setLoadError('Sign in again to load incident reports.');return;}try{const result=await listIncidentReports(token);setReports(Array.isArray(result?.reports)?result.reports:[]);}catch(error){setLoadError(error.message||'Unable to load incident reports.');}finally{setLoading(false);}},[token]);
  useEffect(() => {
    let active = true;
    if (!token) {
      Promise.resolve().then(() => { if (active) { setLoadError('Sign in again to load incident reports.'); setLoading(false); } });
      return () => { active = false; };
    }
    listIncidentReports(token).then((result) => {
      if (active) setReports(Array.isArray(result?.reports) ? result.reports : []);
    }).catch((error) => {
      if (active) setLoadError(error.message || 'Unable to load incident reports.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const filteredReports = useMemo(() => reports.filter((report) =>
    (categoryFilter === 'All' || report.category === categoryFilter)
    && (statusFilter === 'All' || report.status === statusFilter),
  ), [reports, categoryFilter, statusFilter]);
  const selectedReport = reports.find((report) => report.id === selectedId) || null;

  const openReport = async (report) => {
    setSelectedId(report.id);
    setNoteDraft(report.adminNotes || '');
    if (!report.hasAttachment || report.attachmentUri) return;
    setAttachmentLoading(true);
    try {
      const attachmentUri = await getIncidentAttachment(token, report.id, true);
      setReports((current) => current.map((item) => item.id === report.id ? { ...item, attachmentUri } : item));
    } catch (error) {
      showAlert('Unable to load incident photo', error.message || 'Please try again.');
    } finally {
      setAttachmentLoading(false);
    }
  };
  const updateStatus = async (status) => {
    if (!selectedReport || saving || selectedReport.status === status) return;
    setSaving(true);
    try {
      const updated = await updateAdminIncidentReport(token, selectedReport.id, { status });
      setReports((current) => current.map((report) => report.id === selectedReport.id ? { ...report, ...updated } : report));
    } catch (error) {
      showAlert('Unable to update report status', error.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };
  const saveNote = async () => {
    if (!selectedReport || saving) return;
    setSaving(true);
    try {
      const updated = await updateAdminIncidentReport(token, selectedReport.id, { adminNotes: noteDraft.trim() });
      setReports((current) => current.map((report) => report.id === selectedReport.id ? { ...report, ...updated } : report));
      showAlert('Note saved', 'The administrative note has been saved.');
    } catch (error) {
      showAlert('Unable to save note', error.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={C.primary} />
      {embedded ? <View style={[styles.embeddedHeader,styles.embeddedHeaderRow]}><View><Text style={styles.headerTitle}>Incident reports</Text><Text style={styles.headerSubtitle}>Indang, Cavite</Text></View><Pressable accessibilityRole="button" disabled={loading} onPress={loadReports} style={styles.refreshButton}><Text style={styles.refreshText}>{loading?'Loading':'Refresh'}</Text></Pressable></View> : <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to admin dashboard" onPress={onBack} style={styles.backButton}><Text style={styles.backArrow}>‹</Text></Pressable>
        <View style={styles.headerCopy}><Text style={styles.headerTitle}>Incident report management</Text><Text style={styles.headerSubtitle}>Indang, Cavite</Text></View><Pressable accessibilityRole="button" disabled={loading} onPress={loadReports} style={styles.refreshButton}><Text style={styles.refreshText}>{loading?'Loading':'Refresh'}</Text></Pressable>
      </View>}

      <View style={styles.filterPanel}>
        <FilterSelect label="Category" value={categoryFilter} values={['All', ...CATEGORIES]} onChange={setCategoryFilter} />
        <FilterSelect label="Status" value={statusFilter} values={['All', ...STATUSES]} onChange={setStatusFilter} />
      </View>

      <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.resultCount}>{filteredReports.length} {filteredReports.length === 1 ? 'report' : 'reports'}</Text>
        {loading ? <ActivityIndicator color={C.primary} style={styles.loader} /> : loadError ? <View style={styles.emptyState}><Text style={styles.emptyTitle}>Unable to load reports</Text><Text style={styles.emptyText}>{loadError}</Text><Pressable accessibilityRole="button" onPress={loadReports} style={styles.refreshButton}><Text style={styles.refreshText}>Retry</Text></Pressable></View> : filteredReports.length ? filteredReports.map((report) => (
          <Pressable key={report.id} accessibilityRole="button" onPress={() => openReport(report)} style={[styles.reportCard, report.category === 'Fire' || report.category === 'Medical Emergency' ? styles.urgentCard : null]}>
            <View style={styles.reportCardTop}><Text style={styles.categoryLabel}>{report.category}</Text><StatusBadge status={report.status} /></View>
            <Text style={styles.reportTitle}>{report.title}</Text>
            <Text style={styles.reportDate}>{formatPhilippineTimestamp(report.submittedAt)}</Text>
            <Text numberOfLines={2} style={styles.reportDescription}>{report.description}</Text>
            <Text style={styles.reportLocation}>Location: {report.location}</Text>
            {report.hasAttachment ? <View style={styles.imageIndicator}><Text style={styles.imageIndicatorText}>Photo attachment included</Text></View> : null}
            <Text style={styles.viewDetails}>Review report ›</Text>
          </Pressable>
        )) : (
          <View style={styles.emptyState}><Text style={styles.emptyTitle}>No matching reports</Text><Text style={styles.emptyText}>Change the category or status filter to see more reports.</Text></View>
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
              <View style={styles.infoCard}><Text style={styles.infoLabel}>When the incident happened ({selectedReport.incidentTimeAccuracy||'unknown'})</Text><Text style={styles.bodyText}>{formatPhilippineTimestamp(selectedReport.incidentAt)}</Text><Text style={[styles.infoLabel,styles.secondInfoLabel]}>Report submitted (PHT)</Text><Text style={styles.bodyText}>{formatPhilippineTimestamp(selectedReport.submittedAt)}</Text></View>

              <Text style={styles.sectionTitle}>Description</Text>
              <View style={styles.infoCard}><Text style={styles.bodyText}>{selectedReport.description}</Text></View>

              <Text style={styles.sectionTitle}>Manually entered location</Text>
              <View style={styles.infoCard}>
                <Text style={styles.infoLabel}>Address</Text><Text style={styles.bodyText}>{selectedReport.location}</Text>
                <Text style={[styles.infoLabel, styles.secondInfoLabel]}>Directions / nearby landmark</Text><Text style={styles.bodyText}>{selectedReport.directions || 'Not provided'}</Text>
                <Text style={styles.locationNote}>Location is provided by the report submitter.</Text>
              </View>

              <Text style={styles.sectionTitle}>Photo attachment</Text>
              {selectedReport.hasAttachment ? attachmentLoading ? <ActivityIndicator color={C.primary} style={styles.attachmentLoading} /> : selectedReport.attachmentUri ? (
                <Image source={{ uri: selectedReport.attachmentUri }} style={styles.attachmentImage} resizeMode="cover" accessibilityLabel="Report image" />
              ) : (
                <View style={styles.noImage}><Text style={styles.noImageTitle}>Photo unavailable</Text><Text style={styles.noImageText}>The protected attachment could not be loaded.</Text></View>
              ) : <View style={styles.noImage}><Text style={styles.noImageTitle}>No image attached</Text><Text style={styles.noImageText}>No photo was attached to this report.</Text></View>}

              <Text style={styles.sectionTitle}>Internal administrative notes</Text>
              <Text style={styles.internalHint}>Add an internal note for this report.</Text>
              <TextInput accessibilityLabel="Internal administrative notes" value={noteDraft} onChangeText={setNoteDraft} placeholder="Add an internal note" placeholderTextColor={C.muted} multiline maxLength={2000} textAlignVertical="top" style={styles.notesInput} />
              <Pressable accessibilityRole="button" disabled={saving} onPress={saveNote} style={[styles.saveNoteButton, saving && styles.disabledButton]}>{saving ? <ActivityIndicator color={C.primary} /> : <Text style={styles.saveNoteText}>Save note</Text>}</Pressable>

              <Text style={styles.sectionTitle}>Update status</Text>
              <View style={styles.statusActions}>
                {STATUSES.map((status) => <Pressable key={status} accessibilityRole="button" disabled={saving} accessibilityState={{ selected: selectedReport.status === status, disabled: saving }} onPress={() => updateStatus(status)} style={[styles.statusAction, selectedReport.status === status && styles.statusActionSelected, status === 'Resolved' && styles.resolveAction, saving && styles.disabledButton]}><Text style={[styles.statusActionText, selectedReport.status === status && styles.statusActionTextSelected, status === 'Resolved' && selectedReport.status !== status && styles.resolveText]}>{status === 'Resolved' ? 'Mark Resolved' : status}</Text></Pressable>)}
              </View>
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
  embeddedHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  refreshButton: { minWidth: 58, alignItems: 'center', paddingHorizontal: 8, paddingVertical: 9 },
  refreshText: { color: C.white, fontSize: 11, fontWeight: '700' },
  backButton: { ...BUTTON_CONTAINER, width: 42, height: 46, marginRight: 7 },
  backArrow: { color: C.white, fontSize: 32, lineHeight: 36 },
  headerCopy: { flex: 1 },
  headerTitle: { color: C.white, fontSize: 18, fontWeight: '700' },
  headerSubtitle: { color: '#E1E8E2', fontSize: 12, marginTop: 2 },
  filterPanel: { paddingTop: 9, paddingBottom: 2 },
  filterGroup: { marginTop: 7 },
  filterLabel: { color: C.text, fontSize: 11, fontWeight: '700', paddingHorizontal: 16, marginBottom: 6 },
  filterOptions: { paddingHorizontal: 16, gap: 7 },
  filterChip: { ...BUTTON_CONTAINER, flexShrink: 0, minHeight: 34, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 10 },
  filterSelected: { backgroundColor: C.primary, borderColor: C.primary },
  filterText: { ...BUTTON_LABEL, color: C.text, fontSize: 10, fontWeight: '600' },
  filterTextSelected: { color: C.white },
  listContent: { paddingHorizontal: 15, paddingTop: 10, paddingBottom: 28 },
  loader: { marginTop: 24 },
  resultCount: { color: C.muted, fontSize: 11, marginBottom: 8 },
  reportCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 13, marginBottom: 10 },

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
  attachmentLoading: { minHeight: 90 },
  disabledButton: { opacity: 0.65 },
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
  bottomNotice: { backgroundColor: C.redBackground, padding: 10, marginTop: 18 },
  bottomNoticeText: { color: C.red, fontSize: 10, lineHeight: 15 },
});