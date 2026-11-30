import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { BUTTON_CONTAINER, BUTTON_LABEL } from '../styles/buttonLayout';
import { downloadDocumentRequestReceipt, getAdminDigitalCopy, getAdminDocumentPaymentProof, getAdminDocumentRequestAttachment, getDocumentPaymentMethods, listAdminDocumentRequestNotifications, listAdminDocumentRequests, markAdminDocumentRequestNotificationsRead, reviewDocumentPayment, updateAdminDocumentPaymentMethods, updateAdminDocumentProcessingStatus, updateAdminDocumentRequestStatus, uploadDigitalDocument } from '../services/authApi';
import { formatPhilippineDateTime } from '../utils/validation';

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

const STATUSES = ['Pending Payment Verification', 'Pending Review', 'Under Review', 'Approved - Awaiting Payment', 'Processing', 'Ready for Release', 'Released', 'Rejected'];
const STATUS_COLORS = {
  Pending: { text: '#806521', background: '#F2EBD8' },
  'Pending Review': { text: '#806521', background: '#F2EBD8' },
  'Under Review': { text: '#355A75', background: '#E5EDF2' },
  Approved: { text: C.primary, background: C.sage },
  'Approved - Awaiting Payment': { text: '#806521', background: '#F2EBD8' },
  Processing: { text: '#355A75', background: '#E5EDF2' },
  'Ready for Release': { text: C.primary, background: C.sage },
  Released: { text: C.muted, background: '#E9ECE8' },
  'Ready for Pickup': { text: C.primary, background: C.sage },
  Completed: { text: C.muted, background: '#E9ECE8' },
  Rejected: { text: C.red, background: '#F5E8E4' },
};

const INITIAL_REQUESTS = [];

function matchesRequestFilter(request, filter) {
  switch (filter) {
    case 'Pending Payment Verification':
      return request.payment?.status === 'Pending Verification';
    case 'Pending Review':
      return request.status === 'Pending';
    case 'Under Review':
      return request.status === 'Under Review';
    case 'Approved - Awaiting Payment':
      return request.status === 'Approved' && ['Unpaid', 'Rejected'].includes(request.paymentStatus);
    case 'Processing':
      return request.processingStatus === 'Processing';
    case 'Ready for Release':
      return request.processingStatus === 'Ready for Release';
    case 'Released':
      return request.processingStatus === 'Released';
    case 'Rejected':
      return request.status === 'Rejected';
    default:
      return false;
  }
}

function formatRequestDate(value) {
  if (!value || Number.isNaN(new Date(value).getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(value));
}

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
        <StatusBadge status={request.statusLabel || request.status} />
      </View>
      <Text style={styles.reference}>{request.reference}</Text>
      <Text style={styles.requestDate}>{formatRequestDate(request.requested)}</Text>
      {request.payment?.status === 'Pending Verification' ? <Text style={styles.detailsLink}>Payment awaiting verification · {request.payment.method} · ₱{Number(request.payment.amount).toFixed(2)}</Text> : <Text style={styles.detailsLink}>Review submitted information</Text>}
    </Pressable>
  );
}

function Timeline({ request }) {
  const rejection = request.status === 'Rejected';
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
              <Text style={[styles.timelineStatus, isCurrent && styles.timelineStatusCurrent, rejected && styles.timelineStatusRejected]}>{entry.status === 'Pending' ? 'Pending Review' : entry.status === 'Ready for Pickup' ? 'Ready for Release' : entry.status === 'Completed' ? 'Released' : entry.status === 'Approved' && request.statusLabel === 'Approved - Awaiting Payment' ? 'Approved - Awaiting Payment' : entry.status}</Text>
              <Text style={styles.timelineDate}>{entry.date}</Text>
              {entry.reason ? <Text style={styles.timelineReason}>Reason: {entry.reason}</Text> : null}
            </View>
          </View>
        );
      })}
      {!rejection && request.processingStatus !== 'Released' ? (
        <Text style={styles.timelineHint}>Later stages appear as the request status changes.</Text>
      ) : null}
    </View>
  );
}

export default function AdminDocumentRequestsScreen({ onBack, embedded = false, initialFilter = 'All', initialSelectedId = null, onInitialSelectedIdHandled, notificationsOpen = false, onNotificationsClose, onPaymentNotificationPress, token }) {
  const [requests, setRequests] = useState(INITIAL_REQUESTS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState(initialFilter);
  const [selectedId, setSelectedId] = useState(null);
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [viewingCopy, setViewingCopy] = useState(false);
  const [openingAttachmentId, setOpeningAttachmentId] = useState(null);
  const [attachmentPreview, setAttachmentPreview] = useState(null);
  const [paymentRejectMode, setPaymentRejectMode] = useState(false);
  const [paymentRejectionReason, setPaymentRejectionReason] = useState('');
  const [paymentProofPreview, setPaymentProofPreview] = useState(null);
  const [paymentSettings, setPaymentSettings] = useState([]);
  const [paymentSettingsOpen, setPaymentSettingsOpen] = useState(false);
  const [paymentSettingsSaving, setPaymentSettingsSaving] = useState(false);
  const [adminNotifications, setAdminNotifications] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState('');

  const loadRequests=useCallback(async()=>{
    setLoading(true);setLoadError('');
    if(!token){setLoadError('Sign in again to load document requests.');setLoading(false);return;}
    try{const result=await listAdminDocumentRequests(token);setRequests(Array.isArray(result?.requests)?result.requests:[]);}
    catch(error){setLoadError(error.message||'Unable to load document requests.');}
    finally{setLoading(false);}
  },[token]);
  useEffect(() => {
    let active = true;
    if (!token) {
      Promise.resolve().then(() => { if (active) { setLoadError('Sign in again to load document requests.'); setLoading(false); } });
      return () => { active = false; };
    }
    listAdminDocumentRequests(token).then((result) => {
      if (active) setRequests(Array.isArray(result?.requests) ? result.requests : []);
    }).catch((error) => {
      if (active) setLoadError(error.message || 'Unable to load document requests.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => { if (active) setActiveFilter(initialFilter); });
    return () => { active = false; };
  }, [initialFilter]);

  useEffect(() => {
    if (!initialSelectedId || loading || !requests.some((request) => String(request.id) === String(initialSelectedId))) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        setSelectedId(initialSelectedId);
        onInitialSelectedIdHandled?.();
      }
    });
    return () => { active = false; };
  }, [initialSelectedId, loading, requests, onInitialSelectedIdHandled]);

  useEffect(() => {
    if (!notificationsOpen || !token) return undefined;
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      setNotificationsLoading(true);
      setNotificationsError('');
      try {
        const result = await listAdminDocumentRequestNotifications(token);
        if (!active) return;
        setAdminNotifications(Array.isArray(result.notifications) ? result.notifications : []);
        await markAdminDocumentRequestNotificationsRead(token);
      } catch (error) {
        if (active) setNotificationsError(error.message || 'Unable to load notifications.');
      } finally { if (active) setNotificationsLoading(false); }
    });
    return () => { active = false; };
  }, [notificationsOpen, token]);

  useEffect(() => {
    let active = true;
    getDocumentPaymentMethods(token).then((result) => {
      if (active) setPaymentSettings((result.methods || []).filter((item) => ['GCash', 'Maya'].includes(item.method)));
    }).catch(() => {});
    return () => { active = false; };
  }, [token]);

  const updatePaymentSetting = (method, patch) => setPaymentSettings((current) => current.map((item) => item.method === method ? { ...item, ...patch } : item));
  const savePaymentSettings = async () => {
    if (paymentSettingsSaving) return;
    setPaymentSettingsSaving(true);
    try {
      const result = await updateAdminDocumentPaymentMethods(token, paymentSettings);
      setPaymentSettings((result.methods || []).filter((item) => ['GCash', 'Maya'].includes(item.method)));
      Alert.alert('Payment settings saved', 'Residents will see these account details and instructions.');
    } catch (error) { Alert.alert('Unable to save payment settings', error.message || 'Please try again.'); }
    finally { setPaymentSettingsSaving(false); }
  };

  const choosePaymentQr = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, allowsMultipleSelection: false, quality: 0.9, base64: true });
      if (result.canceled || !result.assets?.[0]?.base64) return;
      const asset = result.assets[0];
      const mime = asset.mimeType || 'image/jpeg';
      if (!['image/jpeg', 'image/png'].includes(mime)) throw new Error('Choose a JPG or PNG QR image.');
      if ((asset.fileSize || Math.ceil(asset.base64.length * 0.75)) > 1_400_000) throw new Error('Choose an image smaller than 1.4 MB.');
      updatePaymentSetting('GCash', { qrCodeDataUri: `data:${mime};base64,${asset.base64}` });
    } catch (error) { Alert.alert('Unable to add GCash QR', error.message || 'Choose a JPG or PNG image.'); }
  };

  const selectedRequest = requests.find((request) => request.id === selectedId) || null;
  const filteredRequests = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    return requests.filter((request) => {
      const matchesFilter = activeFilter === 'All' || matchesRequestFilter(request, activeFilter);
      const matchesSearch = !normalized || [request.document, request.reference, request.resident]
        .some((value) => value.toLowerCase().includes(normalized));
      return matchesFilter && matchesSearch;
    });
  }, [requests, search, activeFilter]);

  const changeStatus = async (nextStatus, reason = '') => {
    if (!selectedRequest || saving) return;
    setSaving(true);
    try {
      const result = await updateAdminDocumentRequestStatus(token, selectedRequest.id, nextStatus, reason);
      setRequests((current) => current.map((request) => request.id === selectedId
        ? { ...request, status: nextStatus, statusLabel: result.statusLabel || nextStatus, processingStatus: result.processingStatus || request.processingStatus, rejectionReason: reason, timeline: [...request.timeline, { status: nextStatus, date: result.changedAt, ...(reason ? { reason } : {}) }, ...(result.processingStatus === 'Processing' ? [{ status:'Processing',date:result.changedAt,reason:'No payment is due for this document' }] : [])] }
        : request));
      setRejectMode(false);
      setRejectionReason('');
      setReasonError('');
    } catch (error) {
      Alert.alert('Unable to update request', error.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const changeProcessingStatus = async (nextStatus) => {
    if (!selectedRequest || saving) return;
    setSaving(true);
    try {
      const result = await updateAdminDocumentProcessingStatus(token, selectedRequest.id, nextStatus);
      setRequests((current) => current.map((request) => request.id === selectedRequest.id
        ? { ...request, processingStatus: result.processingStatus, timeline: [...request.timeline, { status:result.processingStatus,date:result.changedAt }] }
        : request));
    } catch (error) { Alert.alert('Unable to update processing status', error.message || 'Please try again.'); }
    finally { setSaving(false); }
  };

  const reviewPayment = async (status) => {
    if (!selectedRequest?.payment || saving) return;
    if (status === 'Rejected' && !paymentRejectionReason.trim()) {
      Alert.alert('Reason required', 'Enter why this payment is being rejected.');
      return;
    }
    setSaving(true);
    try {
      await reviewDocumentPayment(token, selectedRequest.id, selectedRequest.payment.id, status, paymentRejectionReason.trim());
      await loadRequests();
      setPaymentRejectMode(false);
      setPaymentRejectionReason('');
      Alert.alert(status === 'Verified' ? 'Payment verified' : 'Payment rejected', status === 'Verified' ? 'Payment is verified. Document processing can now begin.' : 'The resident can see the rejection reason and submit corrected payment details.');
    } catch (error) { Alert.alert('Unable to review payment', error.message || 'Please try again.'); }
    finally { setSaving(false); }
  };

  const viewPaymentProof = async () => {
    if (!selectedRequest?.payment?.id) return;
    try {
      const file = await getAdminDocumentPaymentProof(token, selectedRequest.id, selectedRequest.payment.id);
      setPaymentProofPreview(file);
    } catch (error) { Alert.alert('Unable to load payment proof', error.message || 'Please try again.'); }
  };

  const chooseDigitalFile = async () => {
    if (!selectedRequest || !selectedRequest.digitalCopy || !selectedRequest.paymentReceipt || uploading) return;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, allowsMultipleSelection: false, quality: 1, base64: true });
      if (result.canceled || !result.assets?.[0]?.base64) return;
      const file = result.assets[0];
      if ((file.fileSize || Math.ceil(file.base64.length * 0.75)) > 5 * 1024 * 1024) { Alert.alert('File too large', 'Choose an image under 5 MB.'); return; }
      const mime = file.mimeType || 'image/jpeg';
      if (!['image/jpeg','image/png','image/webp'].includes(mime)) { Alert.alert('Unsupported file', 'Choose a JPEG, PNG, or WebP document image.'); return; }
      setUploading(true);
      const uploaded = await uploadDigitalDocument(token, selectedRequest.id, { name: `Solicitation-${selectedRequest.reference}.${mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1]}`, data: `data:${mime};base64,${file.base64}` });
      setRequests((current) => current.map((request) => request.id === selectedRequest.id ? { ...request, digitalAvailable: true, digitalDeliveryStatus: uploaded.digitalDeliveryStatus, digitalAvailableAt: uploaded.digitalAvailableAt } : request));
    } catch (error) { Alert.alert('Unable to upload digital copy', error.message || 'Please try again.'); }
    finally { setUploading(false); }
  };

  const openDigitalCopy = async () => {
    if (!selectedRequest || viewingCopy) return;
    setViewingCopy(true);
    try {
      const file = await getAdminDigitalCopy(token, selectedRequest.id);
      if (typeof window !== 'undefined') {
        const link=document.createElement('a');link.href=file.uri;link.download=file.name;link.click();
        Alert.alert('Digital document ready', `${file.name} was downloaded.`);
      } else {
        const localFile = new File(file.uri);
        if (!localFile.exists || !localFile.size) throw new Error('The downloaded document is missing or empty. Please try again.');
        let madeAvailable = false;
        try {
          if (await localFile.canPreview()) {
            await localFile.preview({ title: file.name, mimeType: file.mime });
            madeAvailable = true;
          }
        } catch {}
        if (!madeAvailable && await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(localFile.uri, { dialogTitle: `Open or share ${file.name}`, mimeType: file.mime, UTI: file.mime === 'application/pdf' ? 'com.adobe.pdf' : undefined });
          madeAvailable = true;
        }
        if (!madeAvailable) {
          throw new Error('The file was saved in app storage, but no compatible viewer or sharing option is available.');
        }
        Alert.alert('Digital document ready', `${file.name} was downloaded and is available to open or share.`);
      }
    } catch(error) { Alert.alert('Unable to load digital copy',error.message||'Please try again.'); }
    finally { setViewingCopy(false); }
  };

  const downloadOfficialReceipt = async () => {
    if (!selectedRequest?.paymentReceipt || openingAttachmentId) return;
    setOpeningAttachmentId('receipt');
    try {
      const file = await downloadDocumentRequestReceipt(token, selectedRequest.id, true);
      if (Platform.OS === 'web') {
        const link = document.createElement('a'); link.href = file.uri; link.download = file.name; link.click();
      } else {
        await Sharing.shareAsync(file.uri, { dialogTitle: 'View or save official receipt', mimeType: file.mime, UTI: 'com.adobe.pdf' });
      }
    } catch (error) {
      Alert.alert('Unable to open receipt', error.message || 'Please try again.');
    } finally {
      setOpeningAttachmentId(null);
    }
  };

  const viewRequestAttachment = async (attachment) => {
    if (!selectedRequest || openingAttachmentId) return;
    const browserWindow = Platform.OS === 'web' && attachment.mimeType === 'application/pdf'
      ? window.open('about:blank', '_blank')
      : null;
    setOpeningAttachmentId(attachment.id);
    try {
      const file = await getAdminDocumentRequestAttachment(token, selectedRequest.id, attachment.id);
      if (attachment.mimeType.startsWith('image/')) {
        setAttachmentPreview({ id: attachment.id, uri: file.uri, name: file.name });
      } else if (Platform.OS === 'web') {
        if (browserWindow) browserWindow.location.href = file.uri;
        else Alert.alert('Preview blocked', 'Allow pop-ups for this site, or use Download / Share to view this PDF.');
      } else {
        const localFile = new File(file.uri);
        let opened = false;
        try {
          if (await localFile.canPreview()) {
            await localFile.preview({ title: file.name, mimeType: file.mime });
            opened = true;
          }
        } catch {}
        if (!opened && await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(localFile.uri, { dialogTitle: `Open ${file.name}`, mimeType: file.mime, UTI: file.mime === 'application/pdf' ? 'com.adobe.pdf' : undefined });
          opened = true;
        }
        if (!opened) throw new Error('No compatible viewer is available on this device.');
      }
    } catch (error) {
      if (browserWindow) browserWindow.close();
      Alert.alert('Unable to open attachment', error.message || 'Please try again.');
    } finally {
      setOpeningAttachmentId(null);
    }
  };

  const downloadRequestAttachment = async (attachment) => {
    if (!selectedRequest || openingAttachmentId) return;
    setOpeningAttachmentId(attachment.id);
    try {
      const file = await getAdminDocumentRequestAttachment(token, selectedRequest.id, attachment.id);
      if (Platform.OS === 'web') {
        const link = document.createElement('a'); link.href = file.uri; link.download = file.name; link.click();
      } else {
        await Sharing.shareAsync(file.uri, { dialogTitle: `Save or share ${file.name}`, mimeType: file.mime, UTI: file.mime === 'application/pdf' ? 'com.adobe.pdf' : undefined });
      }
    } catch (error) {
      Alert.alert('Unable to download attachment', error.message || 'Please try again.');
    } finally {
      setOpeningAttachmentId(null);
    }
  };

  const openReject = () => {
    setRejectionReason('');
    setReasonError('');
    setRejectMode(true);
  };

  const confirmReject = () => {
    if (!rejectionReason.trim()) {
      setReasonError('Enter a rejection reason.');
      return;
    }
    changeStatus('Rejected', rejectionReason.trim());
  };

  const closeDetails = () => {
    setSelectedId(null);
    setRejectMode(false);
    setReasonError('');
    setAttachmentPreview(null);
    setPaymentProofPreview(null);
    setPaymentRejectMode(false);
    setPaymentRejectionReason('');
  };

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.background} />
      {embedded ? <View style={[styles.embeddedHeader,styles.embeddedHeaderRow]}><View><Text style={styles.headerTitle}>Document requests</Text><Text style={styles.headerSubtitle}>Indang, Cavite</Text></View><Pressable accessibilityRole="button" disabled={loading} onPress={loadRequests} style={styles.refreshButton}><Text style={styles.refreshText}>{loading?'Loading':'Refresh'}</Text></Pressable></View> : <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to admin dashboard" onPress={onBack} style={styles.backButton}>
          <Text style={styles.backArrow}>?</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>Document requests</Text>
          <Text style={styles.headerSubtitle}>Indang, Cavite</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Refresh document requests" disabled={loading} onPress={loadRequests} style={styles.refreshButton}><Text style={styles.refreshText}>{loading?'Loading':'Refresh'}</Text></Pressable>
      </View>}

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

      <View style={styles.paymentConfigCard}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: paymentSettingsOpen }} onPress={() => setPaymentSettingsOpen((value) => !value)} style={styles.paymentConfigHeader}>
          <View><Text style={styles.paymentConfigTitle}>Resident payment account settings</Text><Text style={styles.actionHint}>Configure GCash and Maya details residents see after approval.</Text></View>
          <Text style={styles.paymentConfigToggle}>{paymentSettingsOpen ? 'Hide' : 'Edit'}</Text>
        </Pressable>
        {paymentSettingsOpen ? <View style={styles.paymentConfigBody}>
          {paymentSettings.map((item) => <View key={item.method} style={styles.paymentConfigMethod}>
            <Text style={styles.paymentConfigMethodTitle}>{item.method}</Text>
            <Text style={styles.paymentConfigLabel}>Account number</Text>
            <TextInput accessibilityLabel={`${item.method} account number`} value={item.accountNumber || ''} onChangeText={(value) => updatePaymentSetting(item.method, { accountNumber: value })} placeholder="Enter official account number" placeholderTextColor={C.muted} style={styles.paymentConfigInput} />
            <Text style={styles.paymentConfigLabel}>Account holder name</Text>
            <TextInput accessibilityLabel={`${item.method} account holder`} value={item.accountName || ''} onChangeText={(value) => updatePaymentSetting(item.method, { accountName: value })} placeholder="Enter verified account holder" placeholderTextColor={C.muted} style={styles.paymentConfigInput} />
            <Text style={styles.paymentConfigLabel}>Payment instructions</Text>
            <TextInput accessibilityLabel={`${item.method} instructions`} multiline value={item.instructions || ''} onChangeText={(value) => updatePaymentSetting(item.method, { instructions: value })} placeholder="Instructions residents should follow" placeholderTextColor={C.muted} style={[styles.paymentConfigInput, styles.paymentConfigMultiline]} />
            {item.method === 'GCash' ? <View style={styles.paymentQrAdmin}>
              {item.qrCodeDataUri ? <Image accessibilityLabel="Configured GCash payment QR preview" source={{ uri: item.qrCodeDataUri }} style={styles.paymentQrPreview} resizeMode="contain" /> : <Text style={styles.actionHint}>No verified GCash QR configured.</Text>}
              <Pressable accessibilityRole="button" onPress={choosePaymentQr} style={styles.openAttachmentButton}><Text style={styles.openAttachmentText}>{item.qrCodeDataUri ? 'Replace GCash QR image' : 'Add verified GCash QR image'}</Text></Pressable>
              {item.qrCodeDataUri ? <Pressable accessibilityRole="button" onPress={() => updatePaymentSetting('GCash', { qrCodeDataUri: '' })} style={styles.openAttachmentButton}><Text style={styles.openAttachmentText}>Remove QR image</Text></Pressable> : null}
            </View> : null}
          </View>)}
          <Pressable accessibilityRole="button" disabled={paymentSettingsSaving || paymentSettings.length !== 2} onPress={savePaymentSettings} style={[styles.paymentConfigSave, paymentSettingsSaving && styles.disabledButton]}><Text style={styles.paymentConfigSaveText}>{paymentSettingsSaving ? 'Saving…' : 'Save payment settings'}</Text></Pressable>
          <Text style={styles.actionHint}>Use only verified official account details and a verified QR image. Until configured, residents see test-only placeholders.</Text>
        </View> : null}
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
        <Text style={styles.listCaption}>{filteredRequests.length} {filteredRequests.length === 1 ? 'request' : 'requests'}</Text>
        {loading ? <ActivityIndicator color={C.primary} style={styles.loader} /> : loadError ? <View style={styles.emptyState}><Text style={styles.emptyTitle}>Unable to load requests</Text><Text style={styles.emptyText}>{loadError}</Text><ActionButton label="Retry" onPress={loadRequests} /></View> : filteredRequests.length ? filteredRequests.map((request) => (
          <RequestCard key={request.id} request={request} onSelect={setSelectedId} />
        )) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No matching requests</Text>
            <Text style={styles.emptyText}>Try another search or select a different status filter.</Text>
          </View>
        )}
      </ScrollView>

      <Modal visible={notificationsOpen} transparent animationType="slide" onRequestClose={onNotificationsClose}>
        <View style={styles.modalBackdrop}>
          <View style={styles.notificationSheet}>
            <View style={styles.notificationHeader}><Text style={styles.notificationTitle}>Request notifications</Text><Pressable accessibilityRole="button" onPress={onNotificationsClose} style={styles.closeButton}><Text style={styles.closeText}>×</Text></Pressable></View>
            {notificationsLoading ? <ActivityIndicator color={C.primary} style={styles.loader} /> : notificationsError ? <Text style={styles.emptyText}>{notificationsError}</Text> : adminNotifications.length ? <ScrollView>
              {adminNotifications.map((notification) => <Pressable key={notification.id} accessibilityRole="button" onPress={() => onPaymentNotificationPress?.(notification.requestId, notification.type)} style={styles.notificationItem}>
                <Text style={styles.notificationItemTitle}>{notification.type === 'payment_submission' ? 'Payment proof submitted' : 'Document request submitted'}</Text>
                <Text style={styles.notificationItemText}>{notification.resident} · {notification.document}</Text>
                <Text style={styles.notificationReference}>{notification.reference}</Text>
              </Pressable>)}
            </ScrollView> : <Text style={styles.emptyText}>No request notifications.</Text>}
          </View>
        </View>
      </Modal>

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
                  <StatusBadge status={selectedRequest.statusLabel || selectedRequest.status} />
                </View>
                <View style={styles.infoCard}>
                  <InfoRow label="Resident" value={selectedRequest.resident} />
                  <InfoRow label="Mobile" value={selectedRequest.mobile} />
                  <InfoRow label="Address" value={selectedRequest.address} />
                  <InfoRow label="Document" value={selectedRequest.document} />
                  <InfoRow label="Purpose" value={selectedRequest.purpose} />
                  <InfoRow label="Physical copy" value="Mandatory - Pickup at barangay hall" />
                  <InfoRow label="Physical copy fee" value={`₱${Number(selectedRequest.physicalFee).toFixed(2)}`} />
                  <InfoRow label="Digital copy" value={selectedRequest.digitalCopy ? 'Added' : 'Not selected'} />
                  {selectedRequest.document === 'Solicitation' ? <InfoRow label="Digital copy fee" value={`₱${Number(selectedRequest.digitalFee).toFixed(2)}`} /> : null}
                  {selectedRequest.digitalCopy ? <InfoRow label="Digital copy delivery" value={selectedRequest.digitalDeliveryStatus || 'Processing'} /> : null}
                  <InfoRow label="Total amount" value={selectedRequest.fee.replace('â‚±', '₱')} />
                  <InfoRow label="Document processing" value={selectedRequest.processingStatus || 'Not Started'} />
                  <InfoRow label="Requested" value={selectedRequest.requested} />
                  {selectedRequest.rejectionReason ? <InfoRow label="Rejection reason" value={selectedRequest.rejectionReason} /> : null}
                </View>

                <Text style={styles.sectionTitle}>Attachment verification</Text>
                <View style={styles.requirementsCard}>
                  {selectedRequest.documentRequirements?.length ? selectedRequest.documentRequirements.map((requirement) => {
                    const submitted = selectedRequest.attachments?.some((attachment) => attachment.requirementId === requirement.id);
                    return <View key={requirement.id} style={styles.requirementStatusRow}>
                      <View style={styles.submittedAttachmentCopy}>
                        <Text style={styles.submittedAttachmentRequirement}>{requirement.name}{requirement.required ? ' - Required' : ' - Optional'}</Text>
                        <Text style={[styles.requirementStatus, submitted ? styles.requirementSubmitted : requirement.required ? styles.requirementMissing : null]}>{submitted ? 'Submitted' : requirement.required ? 'Missing required document' : 'Not provided (optional)'}</Text>
                      </View>
                    </View>;
                  }) : <Text style={styles.actionHint}>No active document requirements are configured.</Text>}
                </View>

                <Text style={styles.sectionTitle}>Submitted attachments</Text>
                <View style={styles.attachmentsCard}>
                  {selectedRequest.attachments?.length ? selectedRequest.attachments.map((attachment) => (
                    <View key={attachment.id} style={styles.attachmentItem}>
                      <View style={styles.submittedAttachmentRow}>
                        <View style={styles.submittedAttachmentCopy}>
                          <Text style={styles.submittedAttachmentRequirement}>{attachment.requirement}{attachment.required ? ' - Required' : ' - Optional'}</Text>
                          <Text numberOfLines={2} style={styles.submittedAttachmentFilename}>{attachment.originalFilename}</Text>
                          <Text style={styles.submittedAttachmentMeta}>Document type: {attachment.requirement}</Text>
                          <Text style={styles.submittedAttachmentMeta}>File type: {attachment.mimeType} - {(attachment.fileSizeBytes / 1024).toFixed(0)} KB</Text>
                          <Text style={styles.submittedAttachmentMeta}>Uploaded: {attachment.uploadedAt ? formatPhilippineDateTime(attachment.uploadedAt) : 'Date unavailable'}</Text>
                        </View>
                      </View>
                      <View style={styles.attachmentActions}>
                        <Pressable accessibilityRole="button" disabled={openingAttachmentId !== null} onPress={() => viewRequestAttachment(attachment)} style={styles.openAttachmentButton}>
                          {openingAttachmentId === attachment.id ? <ActivityIndicator color={C.primary} /> : <Text style={styles.openAttachmentText}>{attachment.mimeType.startsWith('image/') ? 'Preview image' : 'View PDF'}</Text>}
                        </Pressable>
                        <Pressable accessibilityRole="button" disabled={openingAttachmentId !== null} onPress={() => downloadRequestAttachment(attachment)} style={styles.downloadAttachmentButton}>
                          <Text style={styles.openAttachmentText}>Download / Share</Text>
                        </Pressable>
                      </View>
                      {attachmentPreview?.id === attachment.id ? <View style={styles.attachmentPreviewWrap}>
                        <View style={styles.previewHeading}><Text numberOfLines={1} style={styles.previewName}>{attachmentPreview.name}</Text><Pressable accessibilityRole="button" onPress={() => setAttachmentPreview(null)}><Text style={styles.closePreviewText}>Close</Text></Pressable></View>
                        <Image source={{ uri: attachmentPreview.uri }} style={styles.attachmentImagePreview} resizeMode="contain" accessibilityLabel={`${attachment.requirement} attachment preview`} />
                      </View> : null}
                    </View>
                  )) : <Text style={styles.actionHint}>No attachments were submitted for this request.</Text>}
                </View>
                <Text style={styles.sectionTitle}>Status timeline</Text>
                <View style={styles.timelineCard}><Timeline request={selectedRequest} /></View>

                <View style={styles.receiptCard}>
                  <Text style={styles.receiptTitle}>Payment status: {selectedRequest.paymentStatus || 'Unpaid'}</Text>
                  <InfoRow label="Amount due" value={selectedRequest.fee.replace('â‚±', '₱')} />
                  {selectedRequest.payment ? <>
                    <InfoRow label="Payment amount" value={`₱${Number(selectedRequest.payment.amount).toFixed(2)}`} />
                    <InfoRow label="Method" value={selectedRequest.payment.method} />
                    {selectedRequest.payment.referenceNumber ? <InfoRow label="Reference number" value={selectedRequest.payment.referenceNumber} /> : null}
                    {selectedRequest.payment.proofName ? <InfoRow label="Proof of payment" value={selectedRequest.payment.proofName} /> : null}
                    {selectedRequest.payment.submittedAt ? <InfoRow label="Submitted" value={formatPhilippineDateTime(selectedRequest.payment.submittedAt)} /> : null}
                    {selectedRequest.payment.paidAt ? <InfoRow label="Verified at" value={formatPhilippineDateTime(selectedRequest.payment.paidAt)} /> : null}
                    {selectedRequest.payment.reason ? <InfoRow label="Rejection reason" value={selectedRequest.payment.reason} /> : null}
                    {selectedRequest.payment.proofName ? <Pressable accessibilityRole="button" onPress={viewPaymentProof} style={styles.cashConfirmButton}><Text style={styles.cashConfirmText}>View proof of payment</Text></Pressable> : null}
                    {paymentProofPreview ? <View style={styles.attachmentPreviewWrap}>
                      <View style={styles.previewHeading}><Text numberOfLines={1} style={styles.previewName}>{paymentProofPreview.name}</Text><Pressable accessibilityRole="button" onPress={() => setPaymentProofPreview(null)}><Text style={styles.closePreviewText}>Close</Text></Pressable></View>
                      <Image source={{ uri: paymentProofPreview.uri }} style={styles.attachmentImagePreview} resizeMode="contain" accessibilityLabel="Payment proof preview" />
                    </View> : null}
                  </> : null}
                  {selectedRequest.payment?.status === 'Pending Verification' && !paymentRejectMode ? <View style={[styles.actionRow, styles.paymentActionRow]}>
                    <Pressable accessibilityRole="button" disabled={saving} onPress={() => reviewPayment('Verified')} style={[styles.cashConfirmButton, styles.paymentActionButton]}><Text style={styles.cashConfirmText}>Verify payment</Text></Pressable>
                    <Pressable accessibilityRole="button" disabled={saving} onPress={() => setPaymentRejectMode(true)} style={[styles.rejectButton, styles.paymentActionButton]}><Text style={styles.rejectButtonText}>Reject payment</Text></Pressable>
                  </View> : null}
                  {paymentRejectMode ? <View style={styles.rejectPanel}>
                    <Text style={styles.rejectTitle}>Reject payment</Text>
                    <TextInput accessibilityLabel="Payment rejection reason" multiline value={paymentRejectionReason} onChangeText={setPaymentRejectionReason} placeholder="Explain what needs correction" placeholderTextColor={C.muted} style={styles.reasonInput} textAlignVertical="top" />
                    <View style={styles.actionRow}>
                      <Pressable accessibilityRole="button" disabled={saving} onPress={() => reviewPayment('Rejected')} style={styles.rejectConfirmButton}><Text style={styles.rejectConfirmText}>Confirm rejection</Text></Pressable>
                      <Pressable accessibilityRole="button" onPress={() => setPaymentRejectMode(false)} style={styles.cancelRejectButton}><Text style={styles.cancelRejectText}>Cancel</Text></Pressable>
                    </View>
                  </View> : null}
                  {selectedRequest.paymentReceipt ? <>
                    <InfoRow label="Receipt number" value={selectedRequest.paymentReceipt.receiptNumber} />
                    <InfoRow label="Payment status" value={selectedRequest.paymentReceipt.paymentStatus} />
                    <Pressable accessibilityRole="button" disabled={openingAttachmentId === 'receipt'} onPress={downloadOfficialReceipt} style={styles.cashConfirmButton}>
                      {openingAttachmentId === 'receipt' ? <ActivityIndicator color={C.white} /> : <Text style={styles.cashConfirmText}>View / download official receipt</Text>}
                    </Pressable>
                  </> : null}
                </View>
                {selectedRequest.digitalCopy ? <View style={styles.digitalDeliveryCard}>
                  <Text style={styles.sectionTitle}>Digital document delivery</Text>
                  <Text style={styles.actionHint}>{selectedRequest.digitalDeliveryStatus || 'Processing'}{selectedRequest.digitalAvailableAt ? ` ? ${formatPhilippineDateTime(selectedRequest.digitalAvailableAt)}` : ''}</Text>
                  {selectedRequest.paymentReceipt && !selectedRequest.digitalAvailableAt ? <Pressable accessibilityRole="button" disabled={uploading} onPress={chooseDigitalFile} style={styles.cashConfirmButton}>{uploading ? <ActivityIndicator color={C.white} /> : <Text style={styles.cashConfirmText}>Upload digital document</Text>}</Pressable> : null}
                  {selectedRequest.digitalAvailableAt ? <Pressable accessibilityRole="button" disabled={viewingCopy} onPress={openDigitalCopy} style={styles.cashConfirmButton}>{viewingCopy ? <ActivityIndicator color={C.white} /> : <Text style={styles.cashConfirmText}>View uploaded document</Text>}</Pressable> : null}
                </View> : null}

                {rejectMode ? (
                  <View style={styles.rejectPanel}>
                    <Text style={styles.rejectTitle}>Reject request</Text>
                    <Text style={styles.rejectHint}>Add a reason for the resident.</Text>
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
                      <Pressable accessibilityRole="button" onPress={confirmReject} style={styles.rejectConfirmButton}><Text style={styles.rejectConfirmText}>Confirm rejection</Text></Pressable>
                      <Pressable accessibilityRole="button" onPress={() => setRejectMode(false)} style={styles.cancelRejectButton}><Text style={styles.cancelRejectText}>Cancel</Text></Pressable>
                    </View>
                  </View>
                ) : (
                  <>
                    <View style={styles.actionGrid}>
                      {selectedRequest.status === 'Pending' ? <ActionButton label="Under Review" onPress={() => changeStatus('Under Review')} /> : null}
                      {selectedRequest.status === 'Under Review' ? <ActionButton label="Approve" onPress={() => changeStatus('Approved')} /> : null}
                      {selectedRequest.status === 'Approved' && selectedRequest.processingStatus === 'Not Started' && (selectedRequest.paymentStatus === 'Verified' || selectedRequest.paymentStatus === 'Paid' || selectedRequest.paymentStatus === 'Not Required') ? <ActionButton label="Start Processing" onPress={() => changeProcessingStatus('Processing')} /> : null}
                      {selectedRequest.processingStatus === 'Processing' && (!selectedRequest.digitalCopy || selectedRequest.digitalAvailableAt) ? <ActionButton label="Ready for Release" onPress={() => changeProcessingStatus('Ready for Release')} /> : null}
                      {selectedRequest.processingStatus === 'Ready for Release' ? <ActionButton label="Released" onPress={() => changeProcessingStatus('Released')} /> : null}
                      {['Pending','Under Review'].includes(selectedRequest.status) || (selectedRequest.status === 'Approved' && selectedRequest.processingStatus === 'Not Started' && ['Unpaid','Rejected','Not Required'].includes(selectedRequest.paymentStatus)) ? <Pressable accessibilityRole="button" onPress={openReject} style={styles.rejectButton}><Text style={styles.rejectButtonText}>Reject with reason</Text></Pressable> : null}
                    </View>
                  </>
                )}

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
  embeddedHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  refreshButton: { minWidth: 58, alignItems: 'center', paddingHorizontal: 9, paddingVertical: 8 },
  refreshText: { color: C.primary, fontSize: 11, fontWeight: '700' },
  backButton: { ...BUTTON_CONTAINER, width: 43, height: 44, marginRight: 7 },
  backArrow: { color: C.primary, fontSize: 32, lineHeight: 36 },
  headerCopy: { flex: 1 },
  headerTitle: { color: C.primary, fontSize: 18, fontWeight: '700' },
  headerSubtitle: { color: C.muted, fontSize: 11, marginTop: 3 },
  searchWrap: { marginHorizontal: 14, marginTop: 12 },
  searchInput: { minHeight: 46, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 12, color: C.text, fontSize: 13 },
  paymentConfigCard: { marginHorizontal: 14, marginTop: 10, backgroundColor: C.white, borderWidth: 1, borderColor: C.border },
  paymentConfigHeader: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: 11 },
  paymentConfigTitle: { color: C.primary, fontSize: 13, fontWeight: '700' },
  paymentConfigToggle: { color: C.primary, fontSize: 11, fontWeight: '700', padding: 8 },
  paymentConfigBody: { borderTopWidth: 1, borderTopColor: C.border, padding: 11, gap: 10 },
  paymentConfigMethod: { padding: 10, borderWidth: 1, borderColor: C.border, gap: 5 },
  paymentConfigMethodTitle: { color: C.primary, fontSize: 13, fontWeight: '800', marginBottom: 3 },
  paymentConfigLabel: { color: C.text, fontSize: 10, fontWeight: '600', marginTop: 3 },
  paymentConfigInput: { minHeight: 40, borderWidth: 1, borderColor: C.border, paddingHorizontal: 9, color: C.text, fontSize: 11 },
  paymentConfigMultiline: { minHeight: 64, textAlignVertical: 'top', paddingVertical: 8 },
  paymentQrAdmin: { gap: 7, marginTop: 5 },
  paymentQrPreview: { width: 150, height: 150, backgroundColor: C.white, alignSelf: 'center' },
  paymentConfigSave: { minHeight: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primary, paddingHorizontal: 12 },
  paymentConfigSaveText: { color: C.white, fontSize: 11, fontWeight: '700' },
  filterScroll: { height: 50, flexGrow: 0, flexShrink: 0 },
  filters: { height: 50, flexDirection: 'row', flexGrow: 0, flexShrink: 0, alignItems: 'center', paddingHorizontal: 14, gap: 7 },
  filterChip: { ...BUTTON_CONTAINER, flexGrow: 0, flexShrink: 0, alignSelf: 'center', height: 34, minHeight: 34, paddingHorizontal: 12, backgroundColor: C.white, borderWidth: 1, borderColor: C.border },
  filterSelected: { backgroundColor: C.primary },
  filterText: { ...BUTTON_LABEL, color: C.text, fontSize: 11, lineHeight: 14, fontWeight: '600' },
  filterTextSelected: { color: C.white },
  listContent: { paddingHorizontal: 14, paddingBottom: 24 },
  loader: { marginTop: 24 },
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
  notificationSheet: { maxHeight: '75%', backgroundColor: C.background, borderTopLeftRadius: 12, borderTopRightRadius: 12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 },
  notificationHeader: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  notificationTitle: { color: C.primary, fontSize: 17, fontWeight: '700' },
  notificationItem: { paddingVertical: 12, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: C.border, backgroundColor: C.white },
  notificationItemTitle: { color: C.primary, fontSize: 13, fontWeight: '700' },
  notificationItemText: { color: C.text, fontSize: 12, marginTop: 4 },
  notificationReference: { color: C.muted, fontSize: 11, marginTop: 3 },
  sheetHeader: { height: 38, alignItems: 'center', justifyContent: 'center' },
  sheetHandle: { width: 38, height: 4, backgroundColor: C.border },
  closeButton: { ...BUTTON_CONTAINER, position: 'absolute', right: 0, top: -2, width: 42, height: 42 },
  closeText: { color: C.muted, fontSize: 24 },
  detailContent: { paddingTop: 8, paddingBottom: 28 },
  detailTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 13 },
  detailTitleCopy: { flex: 1 },
  detailTitle: { color: C.text, fontSize: 18, lineHeight: 23, fontWeight: '700' },
  detailReference: { color: C.primary, fontSize: 11, fontWeight: '700', marginTop: 4 },
  infoCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 11, marginBottom: 15 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.border },
  infoLabel: { color: C.muted, fontSize: 11 },
  infoValue: { flexShrink: 1, color: C.text, fontSize: 11, fontWeight: '600', textAlign: 'right' },
  sectionTitle: { color: C.text, fontSize: 15, fontWeight: '700', marginTop: 5, marginBottom: 8 },
  requirementsCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 11, marginBottom: 14 },
  requirementStatusRow: { paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.border },
  requirementStatus: { color: C.muted, fontSize: 10, fontWeight: '600', marginTop: 3 },
  requirementSubmitted: { color: C.primary },
  requirementMissing: { color: C.red },
  attachmentsCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 11, marginBottom: 15 },
  attachmentItem: { paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: C.border },
  submittedAttachmentRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border },
  submittedAttachmentCopy: { flex: 1, minWidth: 0 },
  submittedAttachmentRequirement: { color: C.primary, fontSize: 11, fontWeight: '700' },
  submittedAttachmentFilename: { color: C.text, fontSize: 12, marginTop: 3 },
  submittedAttachmentMeta: { color: C.muted, fontSize: 10, marginTop: 2 },
  attachmentActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  openAttachmentButton: { minWidth: 62, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.primary, paddingHorizontal: 9 },
  downloadAttachmentButton: { minHeight: 36, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border, paddingHorizontal: 9 },
  openAttachmentText: { color: C.primary, fontSize: 11, fontWeight: '700' },
  attachmentPreviewWrap: { marginTop: 10, padding: 8, backgroundColor: C.background, borderWidth: 1, borderColor: C.border },
  previewHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 7 },
  previewName: { color: C.text, fontSize: 11, fontWeight: '600', flex: 1 },
  closePreviewText: { color: C.primary, fontSize: 11, fontWeight: '700', padding: 4 },
  attachmentImagePreview: { width: '100%', height: 280, backgroundColor: C.white },
  timelineCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 12, marginBottom: 14 },
  receiptCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.primary, paddingHorizontal: 11, marginBottom: 14 },
  receiptTitle: { color: C.primary, fontSize: 13, fontWeight: '700', paddingTop: 11 },
  cashConfirmButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primary, paddingHorizontal: 14, marginBottom: 14 },
  paymentActionRow: { marginTop: 9 },
  paymentActionButton: { flex: 1, minWidth: 0, height: 44, minHeight: 44, marginBottom: 0, paddingHorizontal: 8, borderRadius: 8 },
  cashConfirmText: { color: C.white, fontSize: 13, fontWeight: '700' },
  disabledButton: { opacity: 0.65 },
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
  persistenceNotice: { backgroundColor: C.sage, padding: 10, marginTop: 13 },
  persistenceText: { color: C.text, fontSize: 10, lineHeight: 15 },
});
