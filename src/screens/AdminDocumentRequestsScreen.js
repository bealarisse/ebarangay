import { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BUTTON_CONTAINER, BUTTON_LABEL } from '../styles/buttonLayout';

const C = {
  background: '#F7F5EC',
  white: '#FFFFFF',
  primary: '#244C3B',
  text: '#303A35',
  muted: '#5F6A63',
  border: '#D8DED5',
  sage: '#DCE8DE',
  gold: '#B69A5A',
  red: '#8A3B32',
};

const STATUSES = ['Pending', 'Under Review', 'Approved', 'Ready for Pickup', 'Completed', 'Rejected'];
const STATUS_COLORS = {
  Pending: { text: '#806521', background: '#F2EBD8' },
  'Under Review': { text: '#355A75', background: '#E5EDF2' },
  Approved: { text: C.primary, background: C.sage },
  'Ready for Pickup': { text: C.primary, background: C.sage },
  Completed: { text: C.muted, background: '#E9ECE8' },
  Rejected: { text: C.red, background: '#F5E8E4' },
};

const SAMPLE_REQUESTS = [
  {
    id: 'sample-001',
    reference: 'SAMPLE-REQ-2026-001',
    document: 'Barangay Clearance',
    resident: 'Sample Resident A',
    mobile: '09XX XXX 1001',
    address: 'Sample address, Indang, Cavite',
    purpose: 'Employment',
    requested: 'Sample date · Nov 12, 2026',
    fee: '₱50.00 · sample fee',
    status: 'Pending',
    timeline: [{ status: 'Pending', date: 'Sample date · Nov 12, 2026' }],
  },
  {
    id: 'sample-002',
    reference: 'SAMPLE-REQ-2026-002',
    document: 'Certificate of Residency',
    resident: 'Sample Resident B',
    mobile: '09XX XXX 1002',
    address: 'Sample address, Indang, Cavite',
    purpose: 'Personal Use',
    requested: 'Sample date · Nov 10, 2026',
    fee: '₱30.00 · sample fee',
    status: 'Under Review',
    timeline: [
      { status: 'Pending', date: 'Sample date · Nov 10, 2026' },
      { status: 'Under Review', date: 'Sample date · Nov 11, 2026' },
    ],
  },
  {
    id: 'sample-003',
    reference: 'SAMPLE-REQ-2026-003',
    document: 'Indigency Certificate',
    resident: 'Sample Resident C',
    mobile: '09XX XXX 1003',
    address: 'Sample address, Indang, Cavite',
    purpose: 'Medical Assistance',
    requested: 'Sample date · Nov 09, 2026',
    fee: '₱0.00 · sample fee',
    status: 'Approved',
    timeline: [
      { status: 'Pending', date: 'Sample date · Nov 09, 2026' },
      { status: 'Under Review', date: 'Sample date · Nov 10, 2026' },
      { status: 'Approved', date: 'Sample date · Nov 11, 2026' },
    ],
  },
  {
    id: 'sample-004',
    reference: 'SAMPLE-REQ-2026-004',
    document: 'Business Permit',
    resident: 'Sample Resident D',
    mobile: '09XX XXX 1004',
    address: 'Sample business address, Indang, Cavite',
    purpose: 'Business Requirement',
    requested: 'Sample date · Nov 08, 2026',
    fee: '₱200.00 · sample fee',
    status: 'Rejected',
    rejectionReason: 'Sample rejection reason for preview only.',
    timeline: [
      { status: 'Pending', date: 'Sample date · Nov 08, 2026' },
      { status: 'Under Review', date: 'Sample date · Nov 09, 2026' },
      { status: 'Rejected', date: 'Sample date · Nov 10, 2026', reason: 'Sample rejection reason for preview only.' },
    ],
  },
];

function StatusBadge({ status }) {
  const tone = STATUS_COLORS[status] || STATUS_COLORS.Pending;
  return (
    <View style={[styles.statusBadge, { backgroundColor: tone.background }]}>
      <Text style={[styles.statusBadgeText, { color: tone.text }]}>{status}</Text>
    </View>
  );
}

function RequestCard({ request, onSelect }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => onSelect(request.id)} style={styles.requestCard}>
      <View style={styles.requestTop}>
        <View style={styles.requestMain}>
          <Text style={styles.documentName}>{request.document}</Text>
          <Text style={styles.residentName}>{request.resident}</Text>
        </View>
        <StatusBadge status={request.status} />
      </View>
      <Text style={styles.reference}>{request.reference}</Text>
      <Text style={styles.requestDate}>Requested · {request.requested}</Text>
      <Text style={styles.detailsLink}>Review submitted information ›</Text>
    </Pressable>
  );
}

function Timeline({ request }) {
  const rejection = request.status === 'Rejected';
  const currentStatusIndex = STATUSES.indexOf(request.status);
  const shownTimeline = request.timeline;
  return (
    <View style={styles.timeline}>
      {shownTimeline.map((entry, index) => {
        const isCurrent = index === shownTimeline.length - 1;
        const rejected = entry.status === 'Rejected';
        return (
          <View key={`${entry.status}-${index}`} style={styles.timelineRow}>
            <View style={styles.timelineRail}>
              <View style={[styles.timelineDot, isCurrent && styles.timelineDotCurrent, rejected && styles.timelineDotRejected]} />
              {index < shownTimeline.length - 1 ? <View style={styles.timelineLine} /> : null}
            </View>
            <View style={styles.timelineCopy}>
              <Text style={[styles.timelineStatus, isCurrent && styles.timelineStatusCurrent, rejected && styles.timelineStatusRejected]}>{entry.status}</Text>
              <Text style={styles.timelineDate}>{entry.date}</Text>
              {entry.reason ? <Text style={styles.timelineReason}>Reason: {entry.reason}</Text> : null}
            </View>
          </View>
        );
      })}
      {!rejection && currentStatusIndex < STATUSES.indexOf('Completed') ? (
        <Text style={styles.timelineHint}>Later stages are shown after a sample status change.</Text>
      ) : null}
    </View>
  );
}

export default function AdminDocumentRequestsScreen({ onBack, embedded = false }) {
  const [requests, setRequests] = useState(SAMPLE_REQUESTS);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');
  const [selectedId, setSelectedId] = useState(null);
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [reasonError, setReasonError] = useState('');

  const selectedRequest = requests.find((request) => request.id === selectedId) || null;
  const filteredRequests = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    return requests.filter((request) => {
      const matchesFilter = activeFilter === 'All' || request.status === activeFilter;
      const matchesSearch = !normalized || [request.document, request.reference, request.resident]
        .some((value) => value.toLowerCase().includes(normalized));
      return matchesFilter && matchesSearch;
    });
  }, [requests, search, activeFilter]);

  const changeStatus = (nextStatus, reason = '') => {
    if (!selectedRequest) return;
    const entry = {
      status: nextStatus,
      date: 'Just now · local preview only',
      ...(reason ? { reason } : {}),
    };
    setRequests((current) => current.map((request) => request.id === selectedId
      ? { ...request, status: nextStatus, rejectionReason: reason || undefined, timeline: [...request.timeline, entry] }
      : request));
    setRejectMode(false);
    setRejectionReason('');
    setReasonError('');
  };

  const openReject = () => {
    setRejectionReason('');
    setReasonError('');
    setRejectMode(true);
  };

  const confirmReject = () => {
    if (!rejectionReason.trim()) {
      setReasonError('Enter a reason for this sample rejection.');
      return;
    }
    changeStatus('Rejected', rejectionReason.trim());
  };

  const closeDetails = () => {
    setSelectedId(null);
    setRejectMode(false);
    setReasonError('');
  };

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.background} />
      {embedded ? <View style={styles.embeddedHeader}><Text style={styles.headerTitle}>Document requests</Text><Text style={styles.headerSubtitle}>Admin preview · Sample records</Text></View> : <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to admin dashboard" onPress={onBack} style={styles.backButton}>
          <Text style={styles.backArrow}>‹</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>Document requests</Text>
          <Text style={styles.headerSubtitle}>Admin preview · Sample records</Text>
        </View>
      </View>}

      <View style={styles.previewNotice}>
        <Text style={styles.previewTitle}>Frontend-only workflow</Text>
        <Text style={styles.previewText}>Requests and status changes below are sample UI state only. Changes are not saved permanently and no resident notifications are sent.</Text>
      </View>

      <View style={styles.searchWrap}>
        <TextInput
          accessibilityLabel="Search requests"
          onChangeText={setSearch}
          placeholder="Search resident, document, or reference"
          placeholderTextColor={C.muted}
          style={styles.searchInput}
          value={search}
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
        contentContainerStyle={styles.filters}
      >
        {['All', ...STATUSES].map((status) => {
          const selected = activeFilter === status;
          return (
            <Pressable
              key={status}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setActiveFilter(status)}
              style={[styles.filterChip, selected && styles.filterSelected]}
            >
              <Text
                numberOfLines={1}
                style={[styles.filterText, selected && styles.filterTextSelected]}
              >
                {status}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.listCaption}>{filteredRequests.length} sample {filteredRequests.length === 1 ? 'request' : 'requests'}</Text>
        {filteredRequests.length ? filteredRequests.map((request) => (
          <RequestCard key={request.id} request={request} onSelect={setSelectedId} />
        )) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No matching sample requests</Text>
            <Text style={styles.emptyText}>Try another search or select a different status filter.</Text>
          </View>
        )}
      </ScrollView>

      <Modal visible={Boolean(selectedRequest)} transparent animationType="slide" onRequestClose={closeDetails}>
        <View style={styles.modalBackdrop}>
          <View style={styles.detailSheet}>
            <View style={styles.sheetHeader}>
              <View style={styles.sheetHandle} />
              <Pressable accessibilityRole="button" accessibilityLabel="Close request details" onPress={closeDetails} style={styles.closeButton}>
                <Text style={styles.closeText}>×</Text>
              </Pressable>
            </View>
            {selectedRequest ? (
              <ScrollView contentContainerStyle={styles.detailContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <View style={styles.detailTitleRow}>
                  <View style={styles.detailTitleCopy}>
                    <Text style={styles.detailTitle}>{selectedRequest.document}</Text>
                    <Text style={styles.detailReference}>{selectedRequest.reference}</Text>
                  </View>
                  <StatusBadge status={selectedRequest.status} />
                </View>

                <View style={styles.sampleLabel}><Text style={styles.sampleLabelText}>SAMPLE SUBMITTED INFORMATION</Text></View>
                <View style={styles.infoCard}>
                  <InfoRow label="Resident" value={selectedRequest.resident} />
                  <InfoRow label="Mobile" value={selectedRequest.mobile} />
                  <InfoRow label="Address" value={selectedRequest.address} />
                  <InfoRow label="Document" value={selectedRequest.document} />
                  <InfoRow label="Purpose" value={selectedRequest.purpose} />
                  <InfoRow label="Requested" value={selectedRequest.requested} />
                  <InfoRow label="Fee" value={selectedRequest.fee} />
                  {selectedRequest.rejectionReason ? <InfoRow label="Sample rejection reason" value={selectedRequest.rejectionReason} /> : null}
                </View>

                <Text style={styles.sectionTitle}>Status timeline</Text>
                <View style={styles.timelineCard}><Timeline request={selectedRequest} /></View>

                {rejectMode ? (
                  <View style={styles.rejectPanel}>
                    <Text style={styles.rejectTitle}>Reject sample request</Text>
                    <Text style={styles.rejectHint}>Add a reason to include in this local preview timeline.</Text>
                    <TextInput
                      accessibilityLabel="Rejection reason"
                      multiline
                      onChangeText={(value) => { setRejectionReason(value); if (reasonError) setReasonError(''); }}
                      placeholder="Enter rejection reason"
                      placeholderTextColor={C.muted}
                      style={[styles.reasonInput, reasonError && styles.reasonInputError]}
                      textAlignVertical="top"
                      value={rejectionReason}
                    />
                    {reasonError ? <Text style={styles.reasonError}>{reasonError}</Text> : null}
                    <View style={styles.actionRow}>
                      <Pressable accessibilityRole="button" onPress={confirmReject} style={styles.rejectConfirmButton}><Text style={styles.rejectConfirmText}>Confirm sample rejection</Text></Pressable>
                      <Pressable accessibilityRole="button" onPress={() => setRejectMode(false)} style={styles.cancelRejectButton}><Text style={styles.cancelRejectText}>Cancel</Text></Pressable>
                    </View>
                  </View>
                ) : (
                  <>
                    <Text style={styles.sectionTitle}>Update sample status</Text>
                    <Text style={styles.actionHint}>Actions change this screen’s temporary sample state only.</Text>
                    <View style={styles.actionGrid}>
                      <ActionButton label="Under Review" onPress={() => changeStatus('Under Review')} />
                      <ActionButton label="Approve" onPress={() => changeStatus('Approved')} />
                      <ActionButton label="Ready for Pickup" onPress={() => changeStatus('Ready for Pickup')} />
                      <ActionButton label="Complete" onPress={() => changeStatus('Completed')} />
                      <Pressable accessibilityRole="button" onPress={openReject} style={styles.rejectButton}><Text style={styles.rejectButtonText}>Reject with reason</Text></Pressable>
                    </View>
                  </>
                )}

                <View style={styles.persistenceNotice}>
                  <Text style={styles.persistenceText}>No decision is saved permanently, sent to barangay records, or sent to the resident. No notification is sent.</Text>
                </View>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function InfoRow({ label, value }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function ActionButton({ label, onPress }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.actionButton}>
      <Text style={styles.actionButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  header: { minHeight: 74, flexDirection: 'row', alignItems: 'center', backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border, paddingHorizontal: 16 },
  embeddedHeader: { minHeight: 64, justifyContent: 'center', backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border, paddingHorizontal: 18 },
  backButton: { ...BUTTON_CONTAINER, width: 43, height: 44, marginRight: 7 },
  backArrow: { color: C.primary, fontSize: 32, lineHeight: 36 },
  headerCopy: { flex: 1 },
  headerTitle: { color: C.primary, fontSize: 18, fontWeight: '700' },
  headerSubtitle: { color: C.muted, fontSize: 11, marginTop: 3 },
  previewNotice: { backgroundColor: C.sage, borderLeftWidth: 4, borderLeftColor: C.gold, paddingHorizontal: 13, paddingVertical: 10, marginHorizontal: 14, marginTop: 12 },
  previewTitle: { color: C.primary, fontSize: 12, fontWeight: '700' },
  previewText: { color: C.text, fontSize: 11, lineHeight: 16, marginTop: 3 },
  searchWrap: { marginHorizontal: 14, marginTop: 12 },
  searchInput: { minHeight: 46, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 12, color: C.text, fontSize: 13 },
  filterScroll: { height: 50, flexGrow: 0, flexShrink: 0 },
  filters: { height: 50, flexDirection: 'row', flexGrow: 0, flexShrink: 0, alignItems: 'center', paddingHorizontal: 14, gap: 7 },
  filterChip: { ...BUTTON_CONTAINER, flexGrow: 0, flexShrink: 0, alignSelf: 'center', height: 34, minHeight: 34, paddingHorizontal: 12, backgroundColor: C.white, borderWidth: 1, borderColor: C.border },
  filterSelected: { backgroundColor: C.primary },
  filterText: { ...BUTTON_LABEL, color: C.text, fontSize: 11, lineHeight: 14, fontWeight: '600' },
  filterTextSelected: { color: C.white },
  listContent: { paddingHorizontal: 14, paddingBottom: 24 },
  listCaption: { color: C.muted, fontSize: 11, marginBottom: 8 },
  requestCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 13, marginBottom: 9 },
  requestTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  requestMain: { flex: 1 },
  documentName: { color: C.text, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  residentName: { color: C.muted, fontSize: 11, marginTop: 3 },
  statusBadge: { alignSelf: 'flex-start', paddingHorizontal: 7, paddingVertical: 4 },
  statusBadgeText: { fontSize: 10, fontWeight: '700' },
  reference: { color: C.primary, fontSize: 11, fontWeight: '700', marginTop: 10 },
  requestDate: { color: C.muted, fontSize: 10, marginTop: 4 },
  detailsLink: { color: C.primary, fontSize: 11, fontWeight: '700', marginTop: 10 },
  emptyState: { alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 18, paddingVertical: 25 },
  emptyTitle: { color: C.text, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  emptyText: { color: C.muted, fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 4 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(20,35,27,0.48)', justifyContent: 'flex-end' },
  detailSheet: { maxHeight: '94%', backgroundColor: C.background, borderTopLeftRadius: 12, borderTopRightRadius: 12, paddingHorizontal: 15, paddingTop: 7 },
  sheetHeader: { height: 38, alignItems: 'center', justifyContent: 'center' },
  sheetHandle: { width: 38, height: 4, backgroundColor: C.border },
  closeButton: { ...BUTTON_CONTAINER, position: 'absolute', right: 0, top: -2, width: 42, height: 42 },
  closeText: { color: C.muted, fontSize: 24 },
  detailContent: { paddingTop: 8, paddingBottom: 28 },
  detailTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 13 },
  detailTitleCopy: { flex: 1 },
  detailTitle: { color: C.text, fontSize: 18, lineHeight: 23, fontWeight: '700' },
  detailReference: { color: C.primary, fontSize: 11, fontWeight: '700', marginTop: 4 },
  sampleLabel: { backgroundColor: '#F2EBD8', padding: 8, marginBottom: 8 },
  sampleLabelText: { color: '#806521', fontSize: 9, fontWeight: '700', letterSpacing: 0.4 },
  infoCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 11, marginBottom: 15 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.border },
  infoLabel: { color: C.muted, fontSize: 11 },
  infoValue: { flexShrink: 1, color: C.text, fontSize: 11, fontWeight: '600', textAlign: 'right' },
  sectionTitle: { color: C.text, fontSize: 15, fontWeight: '700', marginTop: 5, marginBottom: 8 },
  timelineCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 12, marginBottom: 14 },
  timeline: { paddingTop: 3 },
  timelineRow: { minHeight: 40, flexDirection: 'row' },
  timelineRail: { width: 20, alignItems: 'center' },
  timelineDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: C.border, backgroundColor: C.white, zIndex: 1 },
  timelineDotCurrent: { borderColor: C.primary, backgroundColor: C.primary },
  timelineDotRejected: { borderColor: C.red, backgroundColor: C.red },
  timelineLine: { position: 'absolute', top: 11, bottom: -1, width: 2, backgroundColor: C.border },
  timelineCopy: { flex: 1, paddingLeft: 7, paddingBottom: 8 },
  timelineStatus: { color: C.muted, fontSize: 11, fontWeight: '600' },
  timelineStatusCurrent: { color: C.primary },
  timelineStatusRejected: { color: C.red },
  timelineDate: { color: C.muted, fontSize: 9, marginTop: 2 },
  timelineReason: { color: C.red, fontSize: 10, lineHeight: 14, marginTop: 3 },
  timelineHint: { color: C.muted, fontSize: 10, marginLeft: 27, marginTop: 2 },
  actionHint: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: -4, marginBottom: 8 },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  actionButton: { ...BUTTON_CONTAINER, minHeight: 40, backgroundColor: C.sage, borderWidth: 1, borderColor: C.primary, paddingHorizontal: 9 },
  actionButtonText: { ...BUTTON_LABEL, color: C.primary, fontSize: 10, fontWeight: '700' },
  rejectButton: { ...BUTTON_CONTAINER, minHeight: 40, backgroundColor: '#F5E8E4', borderWidth: 1, borderColor: C.red, paddingHorizontal: 9 },
  rejectButtonText: { ...BUTTON_LABEL, color: C.red, fontSize: 10, fontWeight: '700' },
  rejectPanel: { backgroundColor: C.white, borderWidth: 1, borderColor: '#E7C9C2', padding: 12 },
  rejectTitle: { color: C.red, fontSize: 13, fontWeight: '700' },
  rejectHint: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 3, marginBottom: 8 },
  reasonInput: { minHeight: 72, borderWidth: 1, borderColor: C.border, padding: 9, color: C.text, fontSize: 12 },
  reasonInputError: { borderColor: C.red },
  reasonError: { color: C.red, fontSize: 10, marginTop: 4 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 9 },
  rejectConfirmButton: { ...BUTTON_CONTAINER, minHeight: 40, backgroundColor: C.red, paddingHorizontal: 10 },
  rejectConfirmText: { ...BUTTON_LABEL, color: C.white, fontSize: 10, fontWeight: '700' },
  cancelRejectButton: { ...BUTTON_CONTAINER, minHeight: 40, paddingHorizontal: 10 },
  cancelRejectText: { ...BUTTON_LABEL, color: C.muted, fontSize: 11, fontWeight: '600' },
  persistenceNotice: { backgroundColor: C.sage, borderLeftWidth: 3, borderLeftColor: C.gold, padding: 10, marginTop: 13 },
  persistenceText: { color: C.text, fontSize: 10, lineHeight: 15 },
});
