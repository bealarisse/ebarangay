import { useState } from 'react';
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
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
const FILTER_STATUSES = ['All', 'Pending', 'Under Review', 'Approved', 'Ready for Pickup'];

const SAMPLE_REQUESTS = [
  {
    id: 'sample-request-001',
    document: 'Barangay Clearance',
    reference: 'SAMPLE-REQ-2026-001',
    requested: 'November 12, 2026',
    status: 'Under Review',
    purpose: 'Employment',
    fulfillment: 'Physical Pickup',
    fee: '₱50.00',
    note: 'Example request record for preview only. It is not connected to a resident or barangay record.',
  },
  {
    id: 'sample-request-002',
    document: 'Certificate of Residency',
    reference: 'SAMPLE-REQ-2026-002',
    requested: 'November 10, 2026',
    status: 'Ready for Pickup',
    purpose: 'Personal Use',
    fulfillment: 'Physical Pickup',
    fee: '₱30.00',
    note: 'Example request record for preview only. This status is not a live update.',
  },
  {
    id: 'sample-request-003',
    document: 'Indigency Certificate',
    reference: 'SAMPLE-REQ-2026-003',
    requested: 'November 8, 2026',
    status: 'Rejected',
    purpose: 'Medical Assistance',
    fulfillment: 'Digital PDF Copy',
    fee: '₱0.00',
    note: 'Example request record for preview only. No actual application was reviewed or rejected.',
  },
];

const STATUS_STYLE = {
  Pending: { color: '#7A5B15', background: '#F2EBD8' },
  'Under Review': { color: '#355A75', background: '#E5EDF2' },
  Approved: { color: C.primary, background: C.sage },
  'Ready for Pickup': { color: C.primary, background: C.sage },
  Completed: { color: C.muted, background: '#E9ECE8' },
  Rejected: { color: C.red, background: '#F5E8E4' },
};

function StatusBadge({ status }) {
  const colors = STATUS_STYLE[status] || STATUS_STYLE.Pending;
  return (
    <View style={[styles.statusBadge, { backgroundColor: colors.background }]}>
      <Text style={[styles.statusBadgeText, { color: colors.color }]}>{status}</Text>
    </View>
  );
}

function RequestCard({ request, onSelect }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => onSelect(request)} style={styles.requestCard}>
      <View style={styles.requestCardTop}>
        <Text style={styles.documentName}>{request.document}</Text>
        <StatusBadge status={request.status} />
      </View>
      <Text style={styles.referenceLabel}>Sample reference number</Text>
      <Text style={styles.referenceNumber}>{request.reference}</Text>
      <Text style={styles.requestedDate}>Requested {request.requested}</Text>
      <Text style={styles.viewDetails}>View request details ›</Text>
    </Pressable>
  );
}

function ProgressTimeline({ status }) {
  const activeIndex = STATUSES.indexOf(status);
  const rejected = status === 'Rejected';
  return (
    <View style={styles.timeline}>
      {STATUSES.map((step, index) => {
        const passed = !rejected && activeIndex >= index && index < 5;
        const current = !rejected && activeIndex === index;
        return (
          <View key={step} style={styles.timelineRow}>
            <View style={styles.timelineRail}>
              <View style={[styles.timelineDot, passed && styles.timelineDotPassed, current && styles.timelineDotCurrent, rejected && index === 0 && styles.timelineDotRejected]} />
              {index < STATUSES.length - 1 ? <View style={[styles.timelineLine, passed && activeIndex > index && styles.timelineLinePassed]} /> : null}
            </View>
            <View style={styles.timelineCopy}>
              <Text style={[styles.timelineLabel, current && styles.timelineLabelCurrent, rejected && index === 5 && styles.timelineLabelRejected]}>{step}</Text>
              {current ? <Text style={styles.currentStatusCaption}>Current sample status</Text> : null}
              {rejected && index === 5 ? <Text style={styles.currentStatusCaption}>Current sample status</Text> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export default function DocumentRequestTrackingScreen({ onBack }) {
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [activeFilter, setActiveFilter] = useState('All');
  const filteredRequests = activeFilter === 'All'
    ? SAMPLE_REQUESTS
    : SAMPLE_REQUESTS.filter((request) => request.status === activeFilter);

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.background} />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => selectedRequest ? setSelectedRequest(null) : onBack?.()} style={styles.backButton}>
          <Text style={styles.backArrow}>‹</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>{selectedRequest ? 'Request details' : 'My document requests'}</Text>
          <Text style={styles.headerSubtitle}>Indang, Cavite</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.previewNotice}>
          <Text style={styles.previewTitle}>Preview only · Sample records</Text>
          <Text style={styles.previewText}>These examples are not real requests and are not connected to barangay records. Statuses are not live.</Text>
        </View>

        {selectedRequest ? (
          <>
            <View style={styles.detailHeading}>
              <Text style={styles.documentName}>{selectedRequest.document}</Text>
              <StatusBadge status={selectedRequest.status} />
            </View>
            <View style={styles.detailCard}>
              <Text style={styles.sectionHeading}>Request information</Text>
              <View style={styles.detailRow}><Text style={styles.detailLabel}>Sample reference</Text><Text style={styles.detailValue}>{selectedRequest.reference}</Text></View>
              <View style={styles.detailRow}><Text style={styles.detailLabel}>Date requested</Text><Text style={styles.detailValue}>{selectedRequest.requested}</Text></View>
              <View style={styles.detailRow}><Text style={styles.detailLabel}>Purpose</Text><Text style={styles.detailValue}>{selectedRequest.purpose}</Text></View>
              <View style={styles.detailRow}><Text style={styles.detailLabel}>Fulfillment</Text><Text style={styles.detailValue}>{selectedRequest.fulfillment}</Text></View>
              <View style={styles.detailRow}><Text style={styles.detailLabel}>Sample fee</Text><Text style={styles.detailValue}>{selectedRequest.fee}</Text></View>
            </View>

            <View style={styles.detailCard}>
              <Text style={styles.sectionHeading}>Status progress</Text>
              <ProgressTimeline status={selectedRequest.status} />
            </View>

            <View style={styles.sampleNote}>
              <Text style={styles.sampleNoteText}>{selectedRequest.note}</Text>
            </View>
            <Pressable accessibilityRole="button" onPress={() => setSelectedRequest(null)} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Back to request history</Text>
            </Pressable>
          </>
        ) : SAMPLE_REQUESTS.length ? (
          <>
            <Text style={styles.sectionHeading}>Request history</Text>
            <Text style={styles.sectionSubtitle}>Tap a sample request to view its details and timeline.</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filters}
            >
              {FILTER_STATUSES.map((status) => {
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
            <Text style={styles.listCaption}>
              {filteredRequests.length} sample {filteredRequests.length === 1 ? 'request' : 'requests'}
            </Text>
            {filteredRequests.length ? filteredRequests.map((request) => (
              <RequestCard key={request.id} request={request} onSelect={setSelectedRequest} />
            )) : (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle}>No sample requests in this status</Text>
                <Text style={styles.emptyText}>Choose another status filter to view sample requests.</Text>
              </View>
            )}
          </>
        ) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No document requests yet</Text>
            <Text style={styles.emptyText}>Requests you submit will appear here when request tracking is connected.</Text>
          </View>
        )}
      </ScrollView>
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
  content: { padding: 18, paddingBottom: 30 },
  previewNotice: { backgroundColor: C.sage, borderLeftWidth: 4, borderLeftColor: C.gold, padding: 13, marginBottom: 21 },
  previewTitle: { color: C.primary, fontSize: 13, fontWeight: '700' },
  previewText: { color: C.text, fontSize: 12, lineHeight: 18, marginTop: 4 },
  sectionHeading: { color: C.text, fontSize: 18, lineHeight: 23, fontWeight: '700' },
  sectionSubtitle: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 3, marginBottom: 12 },
  filters: { flexDirection: 'row', flexGrow: 0, flexShrink: 0, alignItems: 'center', paddingVertical: 2, gap: 7 },
  filterChip: { ...BUTTON_CONTAINER, flexGrow: 0, flexShrink: 0, alignSelf: 'flex-start', minHeight: 34, paddingHorizontal: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.white },
  filterSelected: { backgroundColor: C.primary, borderColor: C.primary },
  filterText: { ...BUTTON_LABEL, color: C.text, fontSize: 11, lineHeight: 14, fontWeight: '600' },
  filterTextSelected: { color: C.white },
  listCaption: { color: C.muted, fontSize: 11, marginTop: 7, marginBottom: 8 },
  requestCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 14, marginBottom: 10 },
  requestCardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  documentName: { flex: 1, color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  statusBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 5 },
  statusBadgeText: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
  referenceLabel: { color: C.muted, fontSize: 11, marginTop: 12 },
  referenceNumber: { color: C.primary, fontSize: 13, fontWeight: '700', marginTop: 3 },
  requestedDate: { color: C.muted, fontSize: 12, marginTop: 7 },
  viewDetails: { color: C.primary, fontSize: 12, fontWeight: '700', marginTop: 12 },
  detailHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 13 },
  detailCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 14, marginBottom: 12 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border },
  detailLabel: { color: C.muted, fontSize: 12 },
  detailValue: { flexShrink: 1, color: C.text, fontSize: 12, fontWeight: '600', textAlign: 'right' },
  timeline: { marginTop: 15 },
  timelineRow: { minHeight: 43, flexDirection: 'row' },
  timelineRail: { width: 24, alignItems: 'center' },
  timelineDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: C.border, backgroundColor: C.white, zIndex: 1 },
  timelineDotPassed: { borderColor: C.primary, backgroundColor: C.primary },
  timelineDotCurrent: { width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: C.gold, backgroundColor: C.primary, marginTop: -2 },
  timelineDotRejected: { borderColor: C.red, backgroundColor: C.red },
  timelineLine: { position: 'absolute', top: 13, bottom: -2, width: 2, backgroundColor: C.border },
  timelineLinePassed: { backgroundColor: C.primary },
  timelineCopy: { flex: 1, paddingLeft: 8, paddingBottom: 10 },
  timelineLabel: { color: C.muted, fontSize: 13, lineHeight: 17 },
  timelineLabelCurrent: { color: C.primary, fontWeight: '700' },
  timelineLabelRejected: { color: C.red, fontWeight: '700' },
  currentStatusCaption: { color: C.muted, fontSize: 10, marginTop: 2 },
  sampleNote: { backgroundColor: '#F2EBD8', borderLeftWidth: 3, borderLeftColor: C.gold, padding: 12, marginBottom: 12 },
  sampleNoteText: { color: C.text, fontSize: 12, lineHeight: 18 },
  secondaryButton: { ...BUTTON_CONTAINER, minHeight: 48, borderWidth: 1, borderColor: C.primary, backgroundColor: C.white, paddingHorizontal: 14 },
  secondaryButtonText: { ...BUTTON_LABEL, color: C.primary, fontSize: 13, fontWeight: '700' },
  emptyState: { alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 20, paddingVertical: 32 },
  emptyTitle: { color: C.text, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyText: { color: C.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6 },
});
