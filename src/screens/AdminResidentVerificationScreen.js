import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { getResidentDocument, listResidentApplications, reviewResidentApplication } from '../services/authApi';

import { showAlert } from '../utils/dialogs';
const C = { bg: '#F7F5EC', white: '#fff', primary: '#244C3B', text: '#303A35', muted: '#5F6A63', border: '#D8DED5', sage: '#DCE8DE', red: '#9C3D32' };
const PAGE_SIZE = 10;
const FILTERS = [{ key: 'all', label: 'All' }, { key: 'pending', label: 'Pending' }, { key: 'reviewed', label: 'Reviewed' }];
const SORTS = [{ key: 'submitted_desc', label: 'Newest' }, { key: 'submitted_asc', label: 'Oldest' }, { key: 'name_asc', label: 'Name A–Z' }, { key: 'name_desc', label: 'Name Z–A' }];

export default function AdminResidentVerificationScreen({ token }) {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [documents, setDocuments] = useState({});
  const [reasons, setReasons] = useState({});
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState('pending');
  const [searchText, setSearchText] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('submitted_desc');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const requestId = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(searchText.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    let active = true;
    const currentRequest = ++requestId.current;
    Promise.resolve().then(async () => {
      if (!token) throw new Error('Sign in again to load resident applications.');
      setLoading(true);
      setLoadError('');
      const result = await listResidentApplications(token, { status: filter, q: query, sort, page, limit: PAGE_SIZE });
      if (!Array.isArray(result.applications)) throw new Error('The application service returned invalid data.');
      if (active && currentRequest === requestId.current) {
        setApplications(result.applications);
        setTotal(result.total || 0);
        setPendingCount(result.pendingCount || 0);
      }
    }).catch((error) => {
      if (active && currentRequest === requestId.current) setLoadError(error.message || 'Unable to load applications.');
    }).finally(() => {
      if (active && currentRequest === requestId.current) setLoading(false);
    });
    return () => { active = false; };
  }, [token, filter, query, sort, page, refreshKey]);

  const refresh = () => setRefreshKey((current) => current + 1);

  const loadDocument = async (id, kind) => {
    try {
      const uri = await getResidentDocument(token, id, kind);
      setDocuments((current) => ({ ...current, [`${id}-${kind}`]: uri }));
    } catch (error) {
      showAlert('Unable to view document', error.message || 'Please try again.');
    }
  };

  const review = (item, action) => {
    if (action === 'reject' && !reasons[item.id]?.trim()) {
      showAlert('Reason required', 'Enter the reason so the resident knows what to correct.');
      return;
    }
    showAlert(
      action === 'approve' ? 'Approve application?' : 'Reject application?',
      action === 'approve'
        ? 'Approval creates the resident account. The applicant must activate it with a one-time token and set a password.'
        : 'The application will be marked rejected. The applicant will see this reason.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: action === 'approve' ? 'Approve' : 'Reject',
          style: action === 'reject' ? 'destructive' : 'default',
          onPress: async () => {
            setBusy(item.id);
            try {
              await reviewResidentApplication(token, item.id, action, reasons[item.id] || '');
              setReasons((current) => ({ ...current, [item.id]: '' }));
              refresh();
              showAlert(action === 'approve' ? 'Application approved' : 'Application rejected', action === 'approve'
                ? 'The account is awaiting resident activation. The resident can check status in the app.'
                : 'The rejection reason is recorded and available in the resident status screen.');
            } catch (error) {
              showAlert('Unable to update application', error.message || 'Please try again.');
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  };

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerCopy}>
            <Text style={styles.title}>Resident Applications</Text>
            <Text style={styles.subtitle}>{pendingCount} pending application{pendingCount === 1 ? '' : 's'} awaiting review</Text>
          </View>
          <Pressable accessibilityRole="button" disabled={loading} onPress={refresh} style={styles.refresh}>
            <Text style={styles.refreshText}>{loading ? 'Loading' : 'Refresh'}</Text>
          </Pressable>
        </View>
      </View>
      <View style={styles.controls}>
        <TextInput
          accessibilityLabel="Search applications"
          value={searchText}
          onChangeText={setSearchText}
          placeholder="Search name, email, or ID number"
          placeholderTextColor={C.muted}
          autoCapitalize="none"
          style={styles.search}
        />
        <View style={styles.chipRow}>
          {FILTERS.map((option) => <Pressable key={option.key} onPress={() => { setFilter(option.key); setPage(1); }} style={[styles.chip, filter === option.key && styles.chipSelected]}>
            <Text style={[styles.chipText, filter === option.key && styles.chipTextSelected]}>{option.label}{option.key === 'pending' ? ` (${pendingCount})` : ''}</Text>
          </Pressable>)}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortRow}>
          {SORTS.map((option) => <Pressable key={option.key} onPress={() => { setSort(option.key); setPage(1); }} style={[styles.sortChip, sort === option.key && styles.sortSelected]}>
            <Text style={[styles.sortText, sort === option.key && styles.sortTextSelected]}>{option.label}</Text>
          </Pressable>)}
        </ScrollView>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {loading ? <ActivityIndicator color={C.primary} style={styles.center} /> : loadError ? <View style={styles.empty}>
          <Text style={styles.name}>Unable to load applications</Text>
          <Text style={styles.meta}>{loadError}</Text>
          <Pressable accessibilityRole="button" onPress={refresh} style={styles.refresh}><Text style={styles.refreshText}>Retry</Text></Pressable>
        </View> : applications.length === 0 ? <View style={styles.empty}>
          <Text style={styles.name}>{query ? 'No matching applications' : filter === 'pending' ? 'No pending applications' : 'No applications found'}</Text>
          <Text style={styles.meta}>{query ? 'Try another name, email, or ID number.' : 'Submitted resident applications will appear here.'}</Text>
        </View> : applications.map((item) => <View key={item.id} style={styles.card}>
          <View style={styles.row}>
            <View style={styles.applicantTitle}><Text style={styles.name}>{[item.first_name, item.middle_name, item.last_name, item.suffix].filter(Boolean).join(' ')}</Text><Text style={styles.meta}>{item.email} · {item.contact_number}</Text></View>
            <Text style={[styles.badge, item.status === 'Approved' && styles.approved, item.status === 'Rejected' && styles.rejected]}>{item.status}</Text>
          </View>
          <Text style={styles.detail}>Application EB-{String(item.id).padStart(6, '0')} · Submitted: {new Date(item.submitted_at).toLocaleString()}</Text>
          <Text style={styles.detail}>Birthdate: {item.birthdate} · {item.gender}</Text>
          <Text style={styles.detail}>Address: {item.house_number} {item.street}, {item.purok}</Text>
          <Text style={styles.detail}>{item.id_type} · ID number: {item.id_number}</Text>
          {item.reviewed_at ? <Text style={styles.meta}>Reviewed {new Date(item.reviewed_at).toLocaleString()}{item.reviewer_email ? ` by ${item.reviewer_email}` : ''}</Text> : null}
          <Pressable onPress={() => loadDocument(item.id, 'id')} style={styles.docButton}><Text style={styles.docText}>{documents[`${item.id}-id`] ? 'Reload uploaded ID' : 'View uploaded ID'}</Text></Pressable>
          {documents[`${item.id}-id`] ? <Image accessibilityLabel="Applicant identification document" source={{ uri: documents[`${item.id}-id`] }} style={styles.image} /> : null}
          {item.hasResidencyProof ? <><Pressable onPress={() => loadDocument(item.id, 'residency')} style={styles.docButton}><Text style={styles.docText}>{documents[`${item.id}-residency`] ? 'Reload proof of residency' : 'View proof of residency'}</Text></Pressable>{documents[`${item.id}-residency`] ? <Image accessibilityLabel="Applicant proof of residency" source={{ uri: documents[`${item.id}-residency`] }} style={styles.image} /> : null}</> : null}
          {item.status === 'Pending' ? <>
            <TextInput value={reasons[item.id] || ''} onChangeText={(value) => setReasons((current) => ({ ...current, [item.id]: value }))} placeholder="Rejection reason (required to reject)" multiline maxLength={1000} style={styles.reason} />
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" disabled={busy === item.id} onPress={() => review(item, 'approve')} style={[styles.button, styles.approveButton, busy === item.id && styles.disabled]}><Text style={styles.buttonText}>{busy === item.id ? 'Saving…' : 'Approve'}</Text></Pressable>
              <Pressable accessibilityRole="button" disabled={busy === item.id} onPress={() => review(item, 'reject')} style={[styles.button, styles.rejectButton, busy === item.id && styles.disabled]}><Text style={styles.buttonText}>Reject</Text></Pressable>
            </View>
          </> : item.rejection_reason ? <View style={styles.reasonNote}><Text style={styles.reasonTitle}>Rejection reason</Text><Text style={styles.meta}>{item.rejection_reason}</Text></View> : null}
        </View>)}
        {!loading && !loadError && total > 0 ? <View style={styles.pagination}>
          <Pressable accessibilityRole="button" disabled={page <= 1} onPress={() => setPage((current) => Math.max(1, current - 1))} style={[styles.pageButton, page <= 1 && styles.disabled]}><Text style={styles.pageText}>Previous</Text></Pressable>
          <Text style={styles.pageLabel}>{page} / {pageCount} · {total} result{total === 1 ? '' : 's'}</Text>
          <Pressable accessibilityRole="button" disabled={page >= pageCount} onPress={() => setPage((current) => Math.min(pageCount, current + 1))} style={[styles.pageButton, page >= pageCount && styles.disabled]}><Text style={styles.pageText}>Next</Text></Pressable>
        </View> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  header: { backgroundColor: C.primary, padding: 18 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerCopy: { flex: 1 },
  title: { color: C.white, fontSize: 21, fontWeight: '700' },
  subtitle: { color: '#E1E8E2', fontSize: 12, marginTop: 5 },
  refresh: { backgroundColor: C.white, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, alignSelf: 'flex-start' },
  refreshText: { color: C.primary, fontSize: 12, fontWeight: '700' },
  controls: { backgroundColor: C.white, padding: 12, borderBottomWidth: 1, borderBottomColor: C.border, gap: 9 },
  search: { minHeight: 43, borderWidth: 1, borderColor: C.border, borderRadius: 9, paddingHorizontal: 11, color: C.text },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: { borderWidth: 1, borderColor: C.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  chipSelected: { backgroundColor: C.sage, borderColor: C.primary },
  chipText: { color: C.muted, fontSize: 12, fontWeight: '600' },
  chipTextSelected: { color: C.primary, fontWeight: '700' },
  sortRow: { gap: 7 },
  sortChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, backgroundColor: '#F4F5F2' },
  sortSelected: { backgroundColor: C.primary },
  sortText: { color: C.muted, fontSize: 11, fontWeight: '600' },
  sortTextSelected: { color: C.white },
  content: { padding: 14, paddingBottom: 30, gap: 12 },
  center: { marginTop: 30 },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  applicantTitle: { flex: 1 },
  name: { color: C.text, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  badge: { fontSize: 10, fontWeight: '700', color: '#806521', backgroundColor: '#F2EBD8', padding: 6, borderRadius: 6 },
  approved: { color: C.primary, backgroundColor: C.sage },
  rejected: { color: C.red, backgroundColor: '#F5E8E4' },
  meta: { fontSize: 12, color: C.muted, marginTop: 5, lineHeight: 17 },
  detail: { fontSize: 13, color: C.text, marginTop: 8 },
  docButton: { paddingVertical: 10 },
  docText: { color: C.primary, fontWeight: '700', fontSize: 13 },
  image: { width: '100%', height: 210, borderRadius: 8, backgroundColor: C.bg },
  reason: { borderWidth: 1, borderColor: C.border, borderRadius: 9, padding: 10, minHeight: 56, textAlignVertical: 'top', marginTop: 8, color: C.text },
  actions: { flexDirection: 'row', gap: 10, marginTop: 10 },
  button: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  approveButton: { backgroundColor: C.primary },
  rejectButton: { backgroundColor: C.red },
  buttonText: { color: C.white, fontWeight: '700' },
  reasonNote: { backgroundColor: '#F5E8E4', borderRadius: 8, padding: 10, marginTop: 10 },
  reasonTitle: { color: C.red, fontSize: 12, fontWeight: '700' },
  empty: { alignItems: 'center', backgroundColor: C.white, padding: 24, borderRadius: 12, gap: 5 },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 4 },
  pageButton: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9 },
  pageText: { color: C.primary, fontSize: 12, fontWeight: '700' },
  pageLabel: { color: C.muted, fontSize: 11, flex: 1, textAlign: 'center' },
  disabled: { opacity: 0.5 },
});