import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { getAdminActivity, listAdminDocumentRequests, updateAdminDocumentRequestStatus } from '../services/authApi';

import { showAlert } from '../utils/dialogs';
const C = {
  background: '#F7F5EC',
  white: '#FFFFFF',
  primary: '#244C3B',
  text: '#303A35',
  muted: '#5F6A63',
  border: '#D8DED5',
  sage: '#DCE8DE',
};

export default function AdminActivityScreen({ onBack, onActivityPress, token, activityId, activities = [], loadError = '', onRequestDecision }) {
  const [loadedActivity, setLoadedActivity] = useState(null);
  const [detailError, setDetailError] = useState(null);
  const [loadedRequest, setLoadedRequest] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!activityId || !token) return undefined;
    let active = true;
    getAdminActivity(token, activityId)
      .then((result) => { if (active) setLoadedActivity({ id: activityId, activity: result.activity }); })
      .catch((error) => { if (active) setDetailError({ id: activityId, message: error.message || 'Unable to load activity details.' }); });
    return () => { active = false; };
  },[activityId,token]);
  const activityRecords = Array.isArray(activities) ? activities : [];
  const selectedActivity = (loadedActivity?.id === activityId ? loadedActivity.activity : null) || activityRecords.find((item) => item?.id === activityId) || null;
  useEffect(() => {
    let active = true;
    if (!token || selectedActivity?.entityType !== 'document_request' || !selectedActivity.entityId) {
      return undefined;
    }
    listAdminDocumentRequests(token).then((result) => {
      const requests = Array.isArray(result?.requests) ? result.requests : [];
      if (active) setLoadedRequest({ id: selectedActivity.entityId, request: requests.find((item) => item?.id != null && String(item.id) === String(selectedActivity.entityId)) || null });
    }).catch((error) => { if (active) setDetailError({ id: activityId, message: error.message || 'Unable to load current request status.' }); });
    return () => { active = false; };
  }, [token, selectedActivity?.entityId, selectedActivity?.entityType, activityId]);
  const documentRequest = loadedRequest
    && selectedActivity?.entityType === 'document_request'
    && selectedActivity.entityId != null
    && String(loadedRequest.id) === String(selectedActivity.entityId)
    ? loadedRequest.request || null
    : null;
  const activityDetails = Array.isArray(selectedActivity?.details) ? selectedActivity.details : [];
  const decide = async (status, reason = '') => {
    if (!documentRequest || saving) return;
    setSaving(true);
    try {
      await updateAdminDocumentRequestStatus(token, documentRequest.id, status, reason);
      const result = await listAdminDocumentRequests(token);
      const requests = Array.isArray(result?.requests) ? result.requests : [];
      setLoadedRequest({ id: documentRequest.id, request: requests.find((item) => item?.id != null && String(item.id) === String(documentRequest.id)) || null });
      setRejecting(false);
      setRejectionReason('');
      onRequestDecision?.();
    } catch (error) { showAlert('Unable to update request', error.message || 'Please try again.'); }
    finally { setSaving(false); }
  };
  const confirmReject = () => {
    if (!rejectionReason.trim()) { showAlert('Rejection reason required', 'Enter a reason before rejecting this request.'); return; }
    decide('Rejected', rejectionReason.trim());
  };
  const currentDetailError = detailError?.id === activityId ? detailError.message : '';
  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={C.primary} />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to admin dashboard" onPress={onBack} hitSlop={8} style={styles.backButton}>
          <Text style={styles.backArrow}>‹</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.brand}>e-Barangay</Text>
          <Text style={styles.location}>Indang, Cavite · Administration</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{selectedActivity ? selectedActivity.title : 'Recent activity'}</Text>
        <Text style={styles.subtitle}>{selectedActivity ? 'Activity details' : 'All administrative activity'}</Text>
        {selectedActivity ? (
          <View style={styles.detailCard}>
            <View style={styles.detailHeader}>
              <Text style={styles.recordTitle}>{selectedActivity.title}</Text>
              {documentRequest ? <Text style={styles.recordStatus}>{documentRequest.statusLabel || documentRequest.status}</Text> : selectedActivity.status ? <Text style={styles.recordStatus}>{selectedActivity.status}</Text> : null}
            </View>
            {selectedActivity.meta ? <Text style={styles.recordMeta}>{selectedActivity.meta}</Text> : null}
            {currentDetailError ? <Text style={styles.loadError}>{currentDetailError}</Text> : null}
            <View style={styles.detailDivider} />
            {activityDetails.map((detail, index) => {
              const detailText = typeof detail === 'string'
                ? detail
                : detail && typeof detail === 'object'
                  ? [detail.label, detail.value].filter((value) => value != null && value !== '').join(': ') || 'Activity detail unavailable.'
                  : 'Activity detail unavailable.';
              return <Text key={`${index}-${detailText}`} style={styles.detailText}>{detailText}</Text>;
            })}
            {documentRequest ? <>
              <Text style={styles.detailText}>Current status: {documentRequest.statusLabel || documentRequest.status}</Text>
              {documentRequest.timeline?.length > 1 ? <Text style={styles.detailText}>Decision date: {documentRequest.timeline[documentRequest.timeline.length - 1].date}</Text> : null}
              {documentRequest.status === 'Rejected' && documentRequest.rejectionReason ? <Text style={styles.detailText}>Rejection reason: {documentRequest.rejectionReason}</Text> : null}
              {documentRequest.status === 'Pending' ? (rejecting ? <View style={styles.actions}>
                <TextInput accessibilityLabel="Rejection reason" multiline maxLength={1000} value={rejectionReason} onChangeText={setRejectionReason} placeholder="Enter rejection reason (required)" placeholderTextColor={C.muted} style={styles.reasonInput} />
                <Pressable accessibilityRole="button" disabled={saving} onPress={confirmReject} style={styles.rejectButton}><Text style={styles.actionText}>{saving ? 'Saving…' : 'Confirm rejection'}</Text></Pressable>
                <Pressable accessibilityRole="button" onPress={() => setRejecting(false)} style={styles.cancelButton}><Text style={styles.cancelText}>Cancel</Text></Pressable>
              </View> : <View style={styles.actions}>
                <Pressable accessibilityRole="button" disabled={saving} onPress={() => decide('Approved')} style={styles.acceptButton}><Text style={styles.actionText}>{saving ? 'Saving…' : 'Accept'}</Text></Pressable>
                <Pressable accessibilityRole="button" disabled={saving} onPress={() => setRejecting(true)} style={styles.rejectButton}><Text style={styles.actionText}>Reject</Text></Pressable>
              </View>) : null}
            </> : null}
          </View>
        ) : (
          <View style={styles.listCard}>
            {loadError ? <Text style={styles.loadError}>{loadError}</Text> : null}
            {activityRecords.map((item, index) => (
              <Pressable key={item?.id ?? `incomplete-activity-${index}`} accessibilityRole="button" accessibilityLabel={`View details for ${item?.title || 'Activity details unavailable'}`} onPress={()=>item?.id != null && onActivityPress?.(item.id)} style={({pressed})=>[styles.recordRow,index===activityRecords.length-1&&styles.lastRecordRow,pressed&&styles.recordPressed]}>
                <View style={styles.recordCopy}>
                  <Text style={styles.recordTitle}>{item?.title || 'Activity details unavailable'}</Text>
                {item?.meta ? <Text style={styles.recordMeta}>{item.meta}</Text> : null}
                </View>
                {item?.status ? <Text style={styles.recordStatus}>{item.status}</Text> : null}
              </Pressable>
            ))}
            {!activityRecords.length&&!loadError ? <View style={styles.emptyState}><Text style={styles.emptyText}>No recent activity available.</Text></View> : null}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  header: { minHeight: 82, flexDirection: 'row', alignItems: 'center', backgroundColor: C.primary, paddingHorizontal: 16 },
  backButton: { width: 34, height: 44, justifyContent: 'center' },
  backArrow: { color: C.white, fontSize: 34, lineHeight: 38 },
  headerCopy: { flex: 1, paddingLeft: 4 },
  brand: { color: C.white, fontSize: 20, fontWeight: '700' },
  location: { color: '#E1E8E2', fontSize: 12, marginTop: 3 },
  content: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 30 },
  title: { color: C.text, fontSize: 25, fontWeight: '700' },
  subtitle: { color: C.muted, fontSize: 13, marginTop: 4, marginBottom: 16 },
  listCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 12 },
  detailCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 14 },
  detailHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  detailDivider: { height: 1, backgroundColor: C.border, marginVertical: 12 },
  detailText: { color: C.text, fontSize: 13, lineHeight: 20, marginBottom: 8 },
  emptyState: { padding: 16 },
  emptyText: { color: C.muted, fontSize: 12 },
  loadError: { color: '#8A3B32', fontSize: 12, marginTop: 8 },
  recordRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: C.border, paddingVertical: 9, gap: 8 },
  lastRecordRow: { borderBottomWidth: 0 },
  recordCopy: { flex: 1 },
  recordTitle: { color: C.text, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  recordMeta: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 3 },
  recordStatus: { color: C.primary, backgroundColor: C.sage, fontSize: 9, fontWeight: '700', paddingHorizontal: 6, paddingVertical: 4 },
  recordPressed: { backgroundColor: '#F3F6F1' },
  actions: { gap: 8, marginTop: 12 },
  acceptButton: { backgroundColor: C.primary, paddingVertical: 12, alignItems: 'center' },
  rejectButton: { backgroundColor: '#8A3B32', paddingVertical: 12, alignItems: 'center' },
  actionText: { color: C.white, fontSize: 13, fontWeight: '700' },
  cancelButton: { paddingVertical: 10, alignItems: 'center' },
  cancelText: { color: C.muted, fontSize: 13 },
  reasonInput: { minHeight: 82, borderWidth: 1, borderColor: C.border, padding: 10, color: C.text, textAlignVertical: 'top' },
});