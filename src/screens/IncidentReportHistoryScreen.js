import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { getIncidentAttachment, listResidentIncidentReports } from '../services/authApi';

import { showAlert } from '../utils/dialogs';
const C = { background: '#F7F5EC', white: '#FFFFFF', primary: '#244C3B', text: '#303A35', muted: '#5F6A63', border: '#D8DED5', sage: '#DCE8DE', red: '#8A3B32' };
const STATUS_STYLES = {
  New: { color: '#806521', background: '#F2EBD8' },
  'Under Review': { color: '#355A75', background: '#E5EDF2' },
  'In Progress': { color: C.primary, background: C.sage },
  Resolved: { color: C.muted, background: '#E9ECE8' },
};

function formatPht(value) {
  if (!value) return 'Not provided';
  const date = new Date(value);
  return `${new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(date)} PHT`;
}

function StatusBadge({ status }) {
  const tone = STATUS_STYLES[status] || STATUS_STYLES.New;
  return <Text style={[styles.badge, { color: tone.color, backgroundColor: tone.background }]}>{status}</Text>;
}

export default function IncidentReportHistoryScreen({ authToken, onBack }) {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedReport, setSelectedReport] = useState(null);
  const [attachmentUri, setAttachmentUri] = useState(null);
  const [attachmentLoading, setAttachmentLoading] = useState(false);

  const loadReports = useCallback(async () => {
    if (!authToken) {
      setError('Sign in again to view your incident reports.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await listResidentIncidentReports(authToken);
      setReports(Array.isArray(result?.reports) ? result.reports : []);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load your incident reports.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    let active = true;
    if (!authToken) {
      Promise.resolve().then(() => { if (active) { setError('Sign in again to view your incident reports.'); setLoading(false); } });
      return () => { active = false; };
    }
    listResidentIncidentReports(authToken).then((result) => {
      if (active) setReports(Array.isArray(result?.reports) ? result.reports : []);
    }).catch((loadError) => {
      if (active) setError(loadError.message || 'Unable to load your incident reports.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authToken]);

  const openReport = async (report) => {
    setSelectedReport(report);
    setAttachmentUri(null);
    if (!report.hasAttachment) return;
    setAttachmentLoading(true);
    try {
      const uri = await getIncidentAttachment(authToken, report.id);
      setAttachmentUri(uri);
    } catch (loadError) {
      showAlert('Unable to load photo', loadError.message || 'Please try again.');
    } finally {
      setAttachmentLoading(false);
    }
  };

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.white} />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to home" onPress={onBack} style={styles.backButton}><Text style={styles.backArrow}>‹</Text></Pressable>
        <View style={styles.headerCopy}><Text style={styles.headerTitle}>My incident reports</Text><Text style={styles.headerSubtitle}>Indang, Cavite</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Refresh reports" onPress={loadReports} style={styles.refreshButton}><Text style={styles.refreshText}>Refresh</Text></Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.sectionTitle}>Submitted reports</Text>
        <Text style={styles.sectionHint}>Review the status and details of reports submitted from your account.</Text>
        {loading ? <ActivityIndicator color={C.primary} style={styles.loading} /> : error ? (
          <View style={styles.emptyCard}><Text style={styles.emptyTitle}>Unable to load reports</Text><Text style={styles.emptyText}>{error}</Text><Pressable accessibilityRole="button" onPress={loadReports} style={styles.retryButton}><Text style={styles.retryText}>Try again</Text></Pressable></View>
        ) : reports.length ? reports.map((report) => (
          <Pressable key={report.id} accessibilityRole="button" onPress={() => openReport(report)} style={styles.reportCard}>
            <View style={styles.reportTop}><Text style={styles.category}>{report.category}</Text><StatusBadge status={report.status} /></View>
            <Text style={styles.reportTitle}>{report.title}</Text>
            <Text style={styles.timestamp}>{formatPht(report.submittedAt)}</Text>
            <Text style={styles.reportLocation}>Location: {report.location}</Text>
            <Text style={styles.viewDetails}>View report details ›</Text>
          </Pressable>
        )) : <View style={styles.emptyCard}><Text style={styles.emptyTitle}>No reports submitted</Text><Text style={styles.emptyText}>Reports you submit will appear here with their latest status.</Text></View>}
      </ScrollView>

      {selectedReport ? (
        <View style={styles.detailOverlay}>
          <View style={styles.detailSheet}>
            <View style={styles.detailHeader}><Text style={styles.detailHeaderTitle}>Report details</Text><Pressable accessibilityRole="button" accessibilityLabel="Close report details" onPress={() => setSelectedReport(null)} style={styles.closeButton}><Text style={styles.closeText}>×</Text></Pressable></View>
            <ScrollView contentContainerStyle={styles.detailContent} showsVerticalScrollIndicator={false}>
              <View style={styles.reportTop}><Text style={styles.category}>{selectedReport.category}</Text><StatusBadge status={selectedReport.status} /></View>
              <Text style={styles.detailTitle}>{selectedReport.title}</Text>
              <View style={styles.infoCard}>
                <Text style={styles.infoLabel}>Current status</Text><Text style={styles.infoValue}>{selectedReport.status}</Text>
                <Text style={styles.infoLabel}>Report submitted (Philippine Time)</Text><Text style={styles.infoValue}>{formatPht(selectedReport.submittedAt)}</Text>
                <Text style={styles.infoLabel}>When the incident happened ({selectedReport.incidentTimeAccuracy || 'unknown'})</Text><Text style={styles.infoValue}>{formatPht(selectedReport.incidentAt)}</Text>
                <Text style={styles.infoLabel}>Location</Text><Text style={styles.infoValue}>{selectedReport.location}</Text>
                <Text style={styles.infoLabel}>Directions / nearby landmark</Text><Text style={styles.infoValue}>{selectedReport.directions || 'Not provided'}</Text>
              </View>
              <Text style={styles.detailSectionTitle}>Description</Text><View style={styles.infoCard}><Text style={styles.infoValue}>{selectedReport.description}</Text></View>
              <Text style={styles.detailSectionTitle}>Photo attachment</Text>
              {attachmentLoading ? <ActivityIndicator color={C.primary} style={styles.photoLoading} /> : attachmentUri ? <Image source={{ uri: attachmentUri }} style={styles.attachmentImage} resizeMode="cover" accessibilityLabel="Incident photo" /> : <View style={styles.noImage}><Text style={styles.infoValue}>{selectedReport.hasAttachment ? 'Photo could not be displayed.' : 'No photo attached.'}</Text></View>}
            </ScrollView>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  header: { minHeight: 76, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border },
  backButton: { width: 42, height: 46, justifyContent: 'center' },
  backArrow: { color: C.primary, fontSize: 34 },
  headerCopy: { flex: 1 },
  headerTitle: { color: C.primary, fontSize: 18, fontWeight: '700' },
  headerSubtitle: { color: C.muted, fontSize: 12, marginTop: 2 },
  refreshButton: { padding: 10 },
  refreshText: { color: C.primary, fontSize: 12, fontWeight: '700' },
  content: { padding: 16, paddingBottom: 32 },
  sectionTitle: { color: C.text, fontSize: 19, fontWeight: '700' },
  sectionHint: { color: C.muted, fontSize: 12, lineHeight: 17, marginTop: 4, marginBottom: 14 },
  loading: { marginTop: 30 },
  reportCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 14, marginBottom: 10 },
  reportTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  category: { color: C.primary, fontSize: 11, fontWeight: '700' },
  badge: { overflow: 'hidden', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, fontSize: 10, fontWeight: '700' },
  reportTitle: { color: C.text, fontSize: 15, fontWeight: '700', marginTop: 8 },
  timestamp: { color: C.muted, fontSize: 10, marginTop: 5 },
  reportLocation: { color: C.muted, fontSize: 11, marginTop: 6 },
  viewDetails: { color: C.primary, fontSize: 11, fontWeight: '700', marginTop: 10 },
  emptyCard: { alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 24, marginTop: 10 },
  emptyTitle: { color: C.text, fontSize: 14, fontWeight: '700' },
  emptyText: { color: C.muted, fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 5 },
  retryButton: { padding: 12, marginTop: 4 },
  retryText: { color: C.primary, fontSize: 12, fontWeight: '700' },
  detailOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20,35,27,0.45)', justifyContent: 'flex-end' },
  detailSheet: { height: '88%', backgroundColor: C.background, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  detailHeader: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 17, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border },
  detailHeaderTitle: { color: C.text, fontSize: 16, fontWeight: '700' },
  closeButton: { width: 40, height: 42, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: C.muted, fontSize: 26 },
  detailContent: { padding: 16, paddingBottom: 32 },
  detailTitle: { color: C.text, fontSize: 21, fontWeight: '700', marginTop: 9, marginBottom: 14 },
  infoCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 13, marginBottom: 12 },
  infoLabel: { color: C.muted, fontSize: 10, fontWeight: '700', marginTop: 9, marginBottom: 3 },
  infoValue: { color: C.text, fontSize: 12, lineHeight: 18 },
  detailSectionTitle: { color: C.text, fontSize: 13, fontWeight: '700', marginTop: 8, marginBottom: 6 },
  attachmentImage: { width: '100%', height: 220, backgroundColor: C.sage },
  photoLoading: { padding: 26 },
  noImage: { backgroundColor: C.white, padding: 13, borderWidth: 1, borderColor: C.border },
});