import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { BUTTON_CONTAINER, BUTTON_LABEL } from '../styles/buttonLayout';
import { BottomNavigation } from './HomeScreen';
import { downloadDigitalDocument, getDocumentPaymentMethods, getDocumentRequestReceipt, listDocumentRequests, saveDocumentToAndroidDownloads, submitDocumentPayment } from '../services/authApi';
import { formatPhilippineDateTime } from '../utils/validation';
import { DEMO_PAYMENT_DETAILS } from '../data/paymentInstructions';
import { getDocumentRequestDisplayStatus } from '../utils/documentRequestStatus.cjs';

import { showAlert } from '../utils/dialogs';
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

const FILTER_STATUSES = ['All', 'Pending Review', 'Under Review', 'Approved - Awaiting Payment', 'Approved', 'Rejected'];

const STATUS_STYLE = {
  Pending: { color: '#7A5B15', background: '#F2EBD8' },
  'Under Review': { color: '#355A75', background: '#E5EDF2' },
  Approved: { color: C.primary, background: C.sage },
  'Ready for Pickup': { color: C.primary, background: C.sage },
  Completed: { color: C.muted, background: '#E9ECE8' },
  Rejected: { color: C.red, background: '#F5E8E4' },
};

function StatusBadge({ status }) {
  status = status === 'Pending' ? 'Pending Review' : status === 'Ready for Pickup' ? 'Ready for Release' : status === 'Completed' ? 'Released' : status;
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
        <StatusBadge status={getDocumentRequestDisplayStatus(request)} />
      </View>
      <Text style={styles.referenceLabel}>Reference number</Text>
      <Text style={styles.referenceNumber}>{request.reference}</Text>
      <Text style={styles.requestedDate}>Requested {formatPhilippineDateTime(request.requested)}</Text>
      <Text style={styles.viewDetails}>View Request Details</Text>
    </Pressable>
  );
}

function ProgressTimeline({ request }) {
  const history = request.timeline || [];
  const rejected = request.status === 'Rejected';
  return (
    <View style={styles.timeline}>
      {history.map((entry, index) => {
        const current = index === history.length - 1;
        const step = entry.status;
        return (
          <View key={step} style={styles.timelineRow}>
            <View style={styles.timelineRail}>
              <View style={[styles.timelineDot, current && styles.timelineDotCurrent, rejected && styles.timelineDotRejected]} />
              {index < history.length - 1 ? <View style={[styles.timelineLine, !rejected && styles.timelineLinePassed]} /> : null}
            </View>
            <View style={styles.timelineCopy}>
              <Text style={[styles.timelineLabel, current && styles.timelineLabelCurrent, rejected && current && styles.timelineLabelRejected]}>{step === 'Pending' ? 'Pending Review' : step === 'Ready for Pickup' ? 'Ready for Release' : step === 'Completed' ? 'Released' : step === 'Approved' && request.statusLabel === 'Approved - Awaiting Payment' ? 'Approved - Awaiting Payment' : step}</Text>
              {current && entry.date ? <Text style={styles.currentStatusCaption}>{formatPhilippineDateTime(entry.date)}</Text> : null}
              {entry.reason ? <Text style={styles.currentStatusCaption}>{entry.reason}</Text> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export default function DocumentRequestTrackingScreen({ onBack, onNavigate, authToken, requestNotificationCount = 0 }) {
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [activeFilter, setActiveFilter] = useState('All');
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [digitalDownloading, setDigitalDownloading] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [paymentMethod, setPaymentMethod] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentProof, setPaymentProof] = useState(null);
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [receiptVisible, setReceiptVisible] = useState(false);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptData, setReceiptData] = useState(null);
  const selectedPaymentMethod = paymentMethods.find((method) => method.method === paymentMethod);
  const paymentDetails = DEMO_PAYMENT_DETAILS[paymentMethod];

  const loadRequests=useCallback(async()=>{
    setLoading(true);setLoadError('');
    if (!authToken) {
      setLoadError('Sign in again to view your document requests.');
      setLoading(false);
      return;
    }
    try{const result=await listDocumentRequests(authToken);setRequests(Array.isArray(result?.requests)?result.requests:[]);}
    catch(error){setLoadError(error.message||'Unable to load your document requests.');}
    finally{setLoading(false);}
  },[authToken]);
  useEffect(() => {
    let active = true;
    if (!authToken) {
      Promise.resolve().then(() => { if (active) { setLoadError('Sign in again to view your document requests.'); setLoading(false); } });
      return () => { active = false; };
    }
    listDocumentRequests(authToken).then((result) => {
      if (active) setRequests(Array.isArray(result?.requests) ? result.requests : []);
    }).catch((error) => {
      if (active) setLoadError(error.message || 'Unable to load your document requests.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authToken]);

  useEffect(() => {
    let active = true;
    getDocumentPaymentMethods(authToken).then((result) => {
      if (!active) return;
      const enabled = (result.methods || []).filter((item) => item.enabled && ['GCash', 'Maya'].includes(item.method));
      setPaymentMethods(enabled);
      setPaymentMethod((current) => enabled.some((item) => item.method === current) ? current : enabled[0]?.method || '');
    }).catch(() => { if (active) setPaymentMethods([]); });
    return () => { active = false; };
  }, [authToken]);

  const filteredRequests = useMemo(() => activeFilter === 'All'
    ? requests
    : requests.filter((request) => getDocumentRequestDisplayStatus(request) === activeFilter), [activeFilter, requests]);

  const pickPaymentProof = async () => {
    try {
      console.info('[payment-proof] picker-open');
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, allowsMultipleSelection: false, quality: 1 });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      if (typeof asset.uri !== 'string' || !asset.uri) throw new Error('The selected image is unavailable. Choose it again.');
      const mimeType = (asset.mimeType || (/\.png$/i.test(asset.fileName || '') ? 'image/png' : 'image/jpeg')).toLowerCase();
      const fileName = asset.fileName || `payment-proof.${mimeType === 'image/png' ? 'png' : 'jpg'}`;
      if (!['image/jpeg', 'image/png'].includes(mimeType)) throw new Error('Choose a JPG or PNG proof image.');
      const pickedFile = new File(asset.uri);
      console.info('[payment-proof] picker-result', { uriScheme: asset.uri.split(':', 1)[0] || null, pickerSize: asset.fileSize || null, mimeType });
      const cacheName = `${Date.now()}-${fileName.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100)}`;
      const proofDirectory = new Directory(Paths.cache, 'payment-proofs');
      proofDirectory.create({ idempotent: true, intermediates: true });
      const cachedFile = new File(proofDirectory, cacheName);
      await pickedFile.copy(cachedFile);
      if (!cachedFile.exists || !cachedFile.size) throw new Error('The selected image could not be saved for upload. Choose it again.');
      const size = cachedFile.size;
      if (size <= 0 || size > 5 * 1024 * 1024) throw new Error('Payment proof must be larger than 0 bytes and no larger than 5 MB.');
      console.info('[payment-proof] cache-copy-created', { uriScheme: cachedFile.uri.split(':', 1)[0] || null, fileSize: size, mimeType });
      setPaymentProof({ name: fileName, mimeType, uri: cachedFile.uri, size });
      console.info('[payment-proof] cache-copy-stored', { fileSize: size, mimeType, fileName, uriScheme: cachedFile.uri.split(':', 1)[0] || null });
    } catch (error) { showAlert('Unable to add payment proof', error.message || 'Choose a JPG or PNG image and try again.'); }
  };

  const makePaymentSubmission = async () => {
    if (!selectedRequest || paymentSubmitting || !paymentMethod) return;
    if (!Number.isSafeInteger(selectedRequest.id) || selectedRequest.paymentStatus === 'Pending Verification' || selectedRequest.paymentStatus === 'Paid') {
      showAlert('Payment unavailable', 'This request already has a payment awaiting review or has been paid. Refresh your requests to check the latest status.');
      return;
    }
    if (paymentMethod !== 'Cash Payment' && (!paymentReference.trim() || !paymentProof)) {
      showAlert('Payment details required', 'Enter the payment reference number and upload proof of payment.');
      return;
    }
    if (paymentMethod !== 'Cash Payment' && paymentReference.trim().length > 100) {
      showAlert('Invalid reference number', 'The payment reference number must be 100 characters or fewer.');
      return;
    }
    setPaymentSubmitting(true);
    try {
      const cachedProofFile = paymentProof?.uri ? new File(paymentProof.uri) : null;
      if (paymentMethod !== 'Cash Payment') {
        if (!cachedProofFile) throw new Error('Choose a JPG or PNG proof image before submitting.');
        if (!['image/jpeg', 'image/png'].includes(paymentProof?.mimeType)) throw new Error('Choose a JPG or PNG proof image.');
        if (!cachedProofFile.size || cachedProofFile.size !== paymentProof.size) throw new Error('The saved payment proof size changed. Choose it again.');
        console.info('[payment-proof] pre-submit-validated', { fileSize: cachedProofFile.size, mimeType: paymentProof.mimeType, fileName: paymentProof.name, uriScheme: paymentProof.uri.split(':', 1)[0] || null });
      }
      console.info('[payment-proof] submission-start', { requestId: selectedRequest.id, method: paymentMethod, hasProof: Boolean(paymentProof), proofFileSize: paymentProof?.size || null });
      const result = await submitDocumentPayment(authToken, selectedRequest.id, {
        method: paymentMethod,
        referenceNumber: paymentMethod === 'Cash Payment' ? '' : paymentReference.trim(),
        proofName: paymentProof?.name || '',
        proofMimeType: paymentProof?.mimeType || '',
        proofUri: paymentProof?.uri || '',
        proofBase64: '',
        proofSize: paymentProof?.size ?? null,
      });
      const updatedPayment = { ...result.payment, referenceNumber:result.payment.referenceNumber || '', proofName:result.payment.proofName || '', proofMimeType:result.payment.proofMimeType || '' };
      if (updatedPayment.status !== 'Pending Verification') throw new Error('The payment service did not confirm a pending verification status. Refresh your requests before trying again.');
      setRequests((current) => current.map((request) => request.id === selectedRequest.id
        ? { ...request, payment:updatedPayment, paymentStatus:'Pending Verification' }
        : request));
      setSelectedRequest((current) => current?.id === selectedRequest.id
        ? { ...current, payment:updatedPayment, paymentStatus:'Pending Verification' }
        : current);
      try {
        const refreshed = await listDocumentRequests(authToken);
        const updatedRequests = Array.isArray(refreshed.requests) ? refreshed.requests : [];
        setRequests(updatedRequests);
        setSelectedRequest(updatedRequests.find((request) => request.id === selectedRequest.id) || null);
      } catch { /* The payment POST already confirmed persistence; retain its returned pending status. */ }
      setPaymentReference('');
      setPaymentProof(null);
      showAlert('Payment submitted', 'Your payment is pending Barangay Admin verification. It will not be marked paid until verified.');
    } catch (error) { showAlert('Unable to submit payment', error.message || 'Please try again.'); }
    finally { setPaymentSubmitting(false); }
  };

  const viewReceipt = async () => {
    if (!Number.isSafeInteger(selectedRequest?.id) || !authToken || receiptLoading) return;
    setReceiptVisible(true);
    setReceiptLoading(true);
    setReceiptData(null);
    try {
      const result = await getDocumentRequestReceipt(authToken, selectedRequest.id);
      if (!result?.receipt || result.receipt.verificationStatus !== 'Verified' || result.receipt.paymentStatus !== 'Paid' || !result.receipt.receiptNumber) {
        throw new Error('A verified official receipt is not available for this request.');
      }
      setReceiptData(result.receipt);
    } catch (error) {
      setReceiptVisible(false);
      showAlert('Unable to view receipt', error.message || 'Please try again.');
    } finally {
      setReceiptLoading(false);
    }
  };

  const receiptHtml = () => {
    if (!receiptData) return '';
    const escapeHtml = (value) => String(value ?? '-').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
    const row = (label, value) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value || '-')}</td></tr>`;
    const date = (value) => value ? formatPhilippineDateTime(value) : 'Not available';
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      body{font-family:Arial,sans-serif;color:#303a35;margin:30px} header{text-align:center;color:#244c3b;border-bottom:3px solid #244c3b;padding-bottom:16px} h1{font-size:22px;margin:6px} h2{font-size:15px;color:#244c3b;margin:22px 0 6px} .number{font-weight:bold;font-size:18px} table{width:100%;border-collapse:collapse} th,td{text-align:left;padding:10px 6px;border-bottom:1px solid #d8ded5} th{width:42%;color:#5f6a63;font-weight:normal} .amount{font-size:18px;font-weight:bold;color:#244c3b} footer{text-align:center;color:#5f6a63;font-size:10px;margin-top:22px}
      </style></head><body><header><div>${escapeHtml(receiptData.barangayName)}</div><h1>OFFICIAL RECEIPT</h1><div class="number">${escapeHtml(receiptData.receiptNumber)}</div></header>
      <h2>Resident Information</h2><table>${row('Resident name',receiptData.residentName)}${row('Document request number',receiptData.requestReference)}${row('Requested document',receiptData.document)}</table>
      <h2>Payment Information</h2><table><tr><th>Payment amount</th><td class="amount">&#8369;${Number(receiptData.amountPaid).toFixed(2)}</td></tr>${row('Payment method',receiptData.paymentMethod)}${row('Payment reference number',receiptData.paymentReference || receiptData.transactionReference)}${row('Payment transaction ID',receiptData.transactionId)}${row('Transaction date and time',date(receiptData.paidAt))}${row('Payment status',receiptData.paymentStatus)}</table>
      <h2>Receipt Information</h2><table>${row('Receipt issuance date and time',date(receiptData.issuedAt))}${row('Verification status',receiptData.verificationStatus)}${row('Payment verified date and time',date(receiptData.reviewedAt))}</table><footer>Official payment record generated by e-Barangay.</footer></body></html>`;
  };

  const createReceiptPdf = async () => {
    if (!receiptData || receiptData.verificationStatus !== 'Verified') throw new Error('A verified payment receipt is required.');
    const generated = await Print.printToFileAsync({ html: receiptHtml() });
    if (Platform.OS === 'web') return generated;
    const safeReceiptNumber = String(receiptData.receiptNumber).replace(/[^A-Za-z0-9._-]/g, '_');
    const namedFile = new File(Paths.cache, `Official_Receipt_${safeReceiptNumber}.pdf`);
    if (namedFile.exists) namedFile.delete();
    await new File(generated.uri).copy(namedFile);
    if (!namedFile.exists || !namedFile.size) throw new Error('The receipt PDF could not be prepared.');
    return { uri: namedFile.uri };
  };

  const handleDownloadReceipt = async () => {
    try {
      const file = await createReceiptPdf();
      if (Platform.OS === 'web') {
        const anchor = document.createElement('a'); anchor.href = file.uri; anchor.download = `Official_Receipt_${receiptData.receiptNumber}.pdf`; anchor.click();
        showAlert('Receipt downloaded', `Official_Receipt_${receiptData.receiptNumber}.pdf was downloaded.`);
        return;
      }

      const fileName = `Official_Receipt_${String(receiptData.receiptNumber).replace(/[^A-Za-z0-9._-]/g, '_')}.pdf`;
      if (Platform.OS === 'android') {
        const downloadsDirectory = await Directory.pickDirectoryAsync();
        if (!downloadsDirectory) return;
        const destination = downloadsDirectory.createFile(fileName, 'application/pdf');
        await file.copy(destination);
        if (!destination.exists || !destination.size) throw new Error('The PDF was not saved to the selected folder.');
        showAlert('Receipt downloaded', `${fileName} was saved to the selected folder.`);
        return;
      }

      const destination = new File(Paths.document, fileName);
      if (destination.exists) destination.delete();
      await file.copy(destination);
      if (!destination.exists || !destination.size) throw new Error('The PDF could not be saved to Files.');
      showAlert('Receipt downloaded', `${fileName} was saved in e-Barangay Documents.`);
    } catch (error) { showAlert('Unable to download receipt', error.message || 'Please try again.'); }
  };

  const handleShareReceipt = async () => {
    try {
      const file = await createReceiptPdf();
      if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
      await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', dialogTitle: 'Share official receipt', UTI: 'com.adobe.pdf' });
    } catch (error) { showAlert('Unable to share receipt', error.message || 'Please try again.'); }
  };

  const printReceipt = async () => {
    try { await Print.printAsync({ html: receiptHtml() }); }
    catch (error) { showAlert('Unable to print receipt', error.message || 'Please try again.'); }
  };

  const saveDigitalCopy = async () => {
    if (!selectedRequest || digitalDownloading) return;
    setDigitalDownloading(true);
    try {
      const file = await downloadDigitalDocument(authToken, selectedRequest.id);
      if (Platform.OS === 'web') {
        const anchor = document.createElement('a'); anchor.href = file.uri; anchor.download = file.name; anchor.click();
      } else {
        const localFile = new File(file.uri);
        if (!localFile.exists || !localFile.size) throw new Error('The downloaded document is missing or empty. Please try again.');
        await saveDocumentToAndroidDownloads(file);
        if (!(await localFile.canPreview({ mimeType: file.mime }))) throw new Error(`No viewer is available for ${file.mime}. The file was saved in app storage.`);
        await localFile.preview({ title: file.name, mimeType: file.mime });
      }
    } catch (error) { showAlert('Unable to download digital copy', error.message || 'Please try again.'); }
    finally { setDigitalDownloading(false); }
  };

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
        {!selectedRequest?<Pressable accessibilityRole="button" accessibilityLabel="Refresh document requests" disabled={loading} onPress={loadRequests} style={styles.refreshButton}><Text style={styles.refreshText}>{loading?'Loading':'Refresh'}</Text></Pressable>:null}
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {selectedRequest ? (
          <>
            <View style={styles.detailHeading}>
              <Text style={styles.documentName}>{selectedRequest.document}</Text>
              <StatusBadge status={getDocumentRequestDisplayStatus(selectedRequest)} />
            </View>
            <View style={styles.detailCard}>
              <Text style={styles.sectionHeading}>Request information</Text>
              <View style={styles.detailRow}><Text style={styles.detailLabel}>Reference</Text><Text style={styles.detailValue}>{selectedRequest.reference}</Text></View>
              <View style={styles.detailRow}><Text style={styles.detailLabel}>Date requested</Text><Text style={styles.detailValue}>{selectedRequest.requested}</Text></View>
              <View style={styles.detailRow}><Text style={styles.detailLabel}>Purpose</Text><Text style={styles.detailValue}>{selectedRequest.purpose}</Text></View>
              <View style={styles.detailRow}><Text style={styles.detailLabel}>Physical copy</Text><Text style={styles.detailValue}>Mandatory - Pickup at barangay hall</Text></View>
              <View style={styles.detailRow}><Text style={styles.detailLabel}>Physical copy fee</Text><Text style={styles.detailValue}>₱{Number(selectedRequest.physicalFee).toFixed(2)}</Text></View>
              <View style={styles.detailRow}><Text style={styles.detailLabel}>Digital copy</Text><Text style={styles.detailValue}>{selectedRequest.digitalCopy ? 'Added' : 'Not selected'}</Text></View>
              {selectedRequest.document === 'Solicitation' ? <View style={styles.detailRow}><Text style={styles.detailLabel}>Digital copy fee</Text><Text style={styles.detailValue}>₱{Number(selectedRequest.digitalFee).toFixed(2)}</Text></View> : null}
              <View style={styles.detailRow}><Text style={styles.detailLabel}>Total amount</Text><Text style={styles.detailValue}>₱{(Number(selectedRequest.physicalFee) + Number(selectedRequest.digitalFee || 0)).toFixed(2)}</Text></View>
              <View style={styles.detailRow}><Text style={styles.detailLabel}>Document processing</Text><Text style={styles.detailValue}>{selectedRequest.processingStatus || 'Not Started'}</Text></View>
              {selectedRequest.digitalCopy ? <View style={styles.detailRow}><Text style={styles.detailLabel}>Digital copy availability</Text><Text style={styles.detailValue}>{selectedRequest.digitalDeliveryStatus || 'Processing'}</Text></View> : null}
            </View>

            <View style={styles.detailCard}>
              <Text style={styles.sectionHeading}>Status progress</Text>
              <ProgressTimeline request={selectedRequest} />
            </View>

            {selectedRequest.paymentReceipt || selectedRequest.payment?.status === 'Verified' ? (
              <View style={styles.receiptCard}>
                <Text style={styles.receiptTitle}>Payment receipt</Text>
                {selectedRequest.paymentReceipt ? <><View style={styles.detailRow}><Text style={styles.detailLabel}>Receipt number</Text><Text style={styles.detailValue}>{selectedRequest.paymentReceipt.receiptNumber}</Text></View>
                <View style={styles.detailRow}><Text style={styles.detailLabel}>Resident&apos;s name</Text><Text style={styles.detailValue}>{selectedRequest.paymentReceipt.residentName}</Text></View>
                <View style={styles.detailRow}><Text style={styles.detailLabel}>Document requested</Text><Text style={styles.detailValue}>{selectedRequest.paymentReceipt.document}</Text></View>
                <View style={styles.detailRow}><Text style={styles.detailLabel}>Physical copy fee</Text><Text style={styles.detailValue}>₱{Number(selectedRequest.paymentReceipt.physicalFee).toFixed(2)}</Text></View>
                <View style={styles.detailRow}><Text style={styles.detailLabel}>Digital copy</Text><Text style={styles.detailValue}>{selectedRequest.paymentReceipt.digitalCopy ? 'Yes' : 'No'}</Text></View>
                <View style={styles.detailRow}><Text style={styles.detailLabel}>Digital copy fee</Text><Text style={styles.detailValue}>₱{Number(selectedRequest.paymentReceipt.digitalFee).toFixed(2)}</Text></View>
                <View style={styles.detailRow}><Text style={styles.detailLabel}>Amount paid</Text><Text style={styles.detailValue}>₱{Number(selectedRequest.paymentReceipt.amountPaid).toFixed(2)}</Text></View>
                <View style={styles.detailRow}><Text style={styles.detailLabel}>Date and time</Text><Text style={styles.detailValue}>{formatPhilippineDateTime(selectedRequest.paymentReceipt.paidAt)}</Text></View>
                <View style={styles.detailRow}><Text style={styles.detailLabel}>Payment method</Text><Text style={styles.detailValue}>{selectedRequest.paymentReceipt.paymentMethod}</Text></View>
                <View style={[styles.detailRow, styles.lastDetailRow]}><Text style={styles.detailLabel}>Payment status</Text><Text style={styles.paidValue}>{selectedRequest.paymentReceipt.paymentStatus}</Text></View>
                </> : null}
                <Pressable accessibilityRole="button" disabled={receiptLoading} onPress={viewReceipt} style={[styles.downloadButton, receiptLoading && styles.downloadButtonDisabled]}>
                  {receiptLoading ? <ActivityIndicator color={C.white} /> : <Text style={styles.downloadButtonText}>View official receipt</Text>}
                </Pressable>

              </View>
            ) : null}
            <View style={styles.paymentPendingCard}>
              <Text style={styles.receiptTitle}>Payment status: {selectedRequest.paymentStatus || 'Unpaid'}</Text>
              {selectedRequest.payment ? <>
                <Text style={styles.paymentPendingText}>Method: {selectedRequest.payment.method}{selectedRequest.payment.referenceNumber ? ` · Reference ${selectedRequest.payment.referenceNumber}` : ''}</Text>
                {selectedRequest.payment.proofName ? <Text style={styles.paymentPendingText}>Proof submitted: {selectedRequest.payment.proofName}</Text> : null}
                {selectedRequest.payment.reason ? <Text style={styles.paymentRejectedText}>Payment issue: {selectedRequest.payment.reason}</Text> : null}
              </> : null}
              {selectedRequest.paymentStatus === 'Pending Verification' ? <Text style={styles.paymentPendingText}>Your payment details are waiting for Admin verification.</Text> : null}
              {selectedRequest.status === 'Pending' || selectedRequest.status === 'Under Review' ? <Text style={styles.paymentPendingText}>Payment options will be available only after Admin approval.</Text> : null}
              {selectedRequest.status === 'Rejected' ? <Text style={styles.paymentPendingText}>Rejected requests cannot be paid.</Text> : null}
              {selectedRequest.paymentStatus === 'Unpaid' && Number(String(selectedRequest.fee).replace(/[^\d.]/g, '')) === 0 ? <Text style={styles.paymentPendingText}>No payment is required for this document.</Text> : null}
            </View>
            {selectedRequest.status === 'Approved' && Number(String(selectedRequest.fee).replace(/[^\d.]/g, '')) > 0
              && ['Unpaid', 'Rejected'].includes(selectedRequest.paymentStatus) ? (
              <View style={styles.paymentFormCard}>
                <Text style={styles.sectionHeading}>Payment after approval</Text>
                <Text style={styles.paymentPendingText}>Amount due: {selectedRequest.fee}. Choose an enabled method and submit the details for verification.</Text>
                {paymentMethods.length ? <View style={styles.paymentMethods}>
                  {paymentMethods.map((method) => <Pressable key={method.method} accessibilityRole="button" accessibilityState={{ selected: paymentMethod === method.method }} onPress={() => setPaymentMethod(method.method)} style={[styles.paymentMethodButton, paymentMethod === method.method && styles.paymentMethodSelected]}>
                    <Text style={[styles.paymentMethodLabel, paymentMethod === method.method && styles.paymentMethodLabelSelected]}>{method.method}</Text>
                  </Pressable>)}
                </View> : <Text style={styles.paymentPendingText}>The Barangay Admin has not enabled a payment method yet.</Text>}
                {paymentMethod && paymentDetails ? <View accessibilityLabel={`${paymentMethod} payment details`} style={styles.paymentDetailsCard}>
                  <PaymentDetail label="Account Name" value={selectedPaymentMethod?.accountName || paymentDetails.accountName} />
                  <PaymentDetail label="Account Number" value={selectedPaymentMethod?.accountNumber || paymentDetails.accountNumber} />
                </View> : null}
                {paymentMethod ? <>
                  <Text style={styles.inputLabel}>Payment reference number</Text>
                  <TextInput accessibilityLabel="Payment reference number" value={paymentReference} onChangeText={setPaymentReference} placeholder="Enter the transfer reference" placeholderTextColor={C.muted} style={styles.paymentInput} />
                  <Pressable accessibilityRole="button" onPress={pickPaymentProof} style={styles.proofButton}><Text style={styles.proofButtonText}>{paymentProof ? `Change proof: ${paymentProof.name}` : 'Upload proof of payment (JPG or PNG, max 5 MB)'}</Text></Pressable>
                  {paymentProof ? <View style={styles.paymentProofPreview}>
                    <Image source={{ uri: paymentProof.uri }} style={styles.paymentProofImage} resizeMode="contain" accessibilityLabel={`Selected payment proof: ${paymentProof.name}`} />
                    <Text numberOfLines={1} style={styles.paymentProofName}>{paymentProof.name}</Text>
                  </View> : null}
                </> : null}
                {paymentMethod ? <Pressable accessibilityRole="button" disabled={paymentSubmitting} onPress={makePaymentSubmission} style={[styles.downloadButton, paymentSubmitting && styles.downloadButtonDisabled]}>
                  {paymentSubmitting ? <ActivityIndicator color={C.white} /> : <Text style={styles.downloadButtonText}>Submit payment for verification</Text>}
                </Pressable> : null}
              </View>
            ) : null}
            {selectedRequest.digitalCopy ? <View style={styles.detailCard}>
              <Text style={styles.sectionHeading}>Digital document</Text>
              {selectedRequest.digitalAvailable ? <>
                {selectedRequest.digitalAvailableAt ? <Text style={styles.paymentPendingText}>Available since {formatPhilippineDateTime(selectedRequest.digitalAvailableAt)}.</Text> : null}
                <Pressable accessibilityRole="button" disabled={digitalDownloading} onPress={saveDigitalCopy} style={[styles.downloadButton,digitalDownloading&&styles.downloadButtonDisabled]}>{digitalDownloading?<ActivityIndicator color={C.white}/>:<Text style={styles.downloadButtonText}>Download document</Text>}</Pressable>
              </> : <Text style={styles.paymentPendingText}>{selectedRequest.digitalDeliveryStatus === 'Pending release' ? 'Your digital copy is pending release.' : 'No digital copy available yet.'}</Text>}
            </View> : null}
            <Pressable accessibilityRole="button" onPress={() => setSelectedRequest(null)} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Back to request history</Text>
            </Pressable>
          </>
        ) : loading ? (
          <ActivityIndicator color={C.primary} style={styles.loader} />
        ) : loadError ? (
          <View style={styles.emptyState}><Text style={styles.emptyTitle}>Unable to load requests</Text><Text style={styles.emptyText}>{loadError}</Text><Pressable accessibilityRole="button" onPress={loadRequests} style={styles.retryButton}><Text style={styles.retryText}>Retry</Text></Pressable></View>
        ) : requests.length ? (
          <>
            <Text style={styles.sectionHeading}>Request history</Text>
            <Text style={styles.sectionSubtitle}>Tap a request to view its details, payment status, and receipt.</Text>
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
              {filteredRequests.length} {filteredRequests.length === 1 ? 'request' : 'requests'}
            </Text>
            {filteredRequests.length ? filteredRequests.map((request) => (
              <RequestCard key={request.id} request={request} onSelect={setSelectedRequest} />
            )) : (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle}>No requests in this status</Text>
                <Text style={styles.emptyText}>Choose another status filter.</Text>
              </View>
            )}
          </>
        ) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No document requests yet</Text>
            <Text style={styles.emptyText}>Requests you submit will appear here.</Text>
          </View>
        )}
      </ScrollView>
      <BottomNavigation active="My Requests" onChange={onNavigate} notificationCount={requestNotificationCount} />
      <Modal visible={receiptVisible} animationType="slide" statusBarTranslucent={false} onRequestClose={() => setReceiptVisible(false)}>
        <View style={styles.receiptScreen}>
          <StatusBar barStyle="dark-content" backgroundColor={C.background} />
          <View style={styles.receiptHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close receipt" onPress={() => setReceiptVisible(false)} style={styles.receiptCloseButton}><Text style={styles.receiptCloseText}>‹</Text></Pressable>
            <View style={styles.receiptHeaderCopy}>
              <Text style={styles.receiptHeaderTitle}>Official receipt</Text>
              <Text style={styles.headerSubtitle}>Issued payment record</Text>
            </View>
          </View>
          {receiptLoading ? <ActivityIndicator color={C.primary} style={styles.loader} /> : receiptData ? <ScrollView style={styles.receiptScroll} contentContainerStyle={styles.receiptContent} showsVerticalScrollIndicator>
            <View style={styles.officialReceipt}>
              <Text style={[styles.receiptSectionHeading, styles.receiptBarangayHeading]}>Barangay Information</Text>
              <Text style={styles.receiptBarangay}>{receiptData.barangayName}</Text>
              <Text style={styles.officialReceiptTitle}>OFFICIAL RECEIPT</Text>
              <Text style={styles.receiptNumber}>{receiptData.receiptNumber}</Text>
              <View style={styles.receiptRule} />
              <Text style={styles.receiptSectionHeading}>Resident Information</Text>
              <ReceiptRow label="Resident name" value={receiptData.residentName} />
              <ReceiptRow label="Document request number" value={receiptData.requestReference} />
              <ReceiptRow label="Requested document" value={receiptData.document} last />
              <Text style={styles.receiptSectionHeading}>Payment Information</Text>
              <ReceiptRow label="Payment amount" value={`\u20B1${Number(receiptData.amountPaid).toFixed(2)}`} strong />
              <ReceiptRow label="Payment method" value={receiptData.paymentMethod} />
              <ReceiptRow label="Payment reference number" value={receiptData.paymentReference || receiptData.transactionReference || 'Not provided'} />
              {receiptData.transactionId ? <ReceiptRow label="Payment transaction ID" value={receiptData.transactionId} /> : null}
              <ReceiptRow label="Transaction date and time" value={formatPhilippineDateTime(receiptData.paidAt)} />
              <ReceiptRow label="Payment status" value={receiptData.paymentStatus} strong last />
              <Text style={styles.receiptSectionHeading}>Receipt Information</Text>
              <ReceiptRow label="Receipt issuance date and time" value={receiptData.issuedAt ? formatPhilippineDateTime(receiptData.issuedAt) : 'Not available'} />
              <ReceiptRow label="Payment verification date and time" value={receiptData.reviewedAt ? formatPhilippineDateTime(receiptData.reviewedAt) : 'Not available'} />
              <ReceiptRow label="Verification status" value={receiptData.verificationStatus} last />
              <View style={styles.receiptRule} />
              <Text style={styles.receiptFooter}>This official receipt was issued by the e-Barangay payment verification system.</Text>
              <Pressable accessibilityRole="button" onPress={handleDownloadReceipt} style={styles.receiptActionPrimary}><Text style={styles.receiptActionPrimaryText}>Download Receipt as PDF</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={handleShareReceipt} style={styles.receiptAction}><Text style={styles.receiptActionText}>Share Receipt</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={printReceipt} style={styles.receiptAction}><Text style={styles.receiptActionText}>Print Receipt</Text></Pressable>
            </View>
          </ScrollView> : null}
        </View>
      </Modal>
    </View>
  );
}

function ReceiptRow({ label, value, strong = false, last = false }) {
  return <View style={[styles.receiptRow, last && styles.receiptRowLast]}>
    <Text style={styles.receiptRowLabel}>{label}</Text>
    <Text style={[styles.receiptRowValue, strong && styles.receiptRowValueStrong]}>{value || '?'}</Text>
  </View>;
}

function PaymentDetail({ label, value }) {
  return <View style={styles.paymentDetailRow}><Text style={styles.paymentDetailLabel}>{label}</Text><Text selectable style={styles.paymentDetailValue}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  scroll: { flex: 1 },
  header: { minHeight: 76, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border },
  backButton: { ...BUTTON_CONTAINER, width: 46, height: 46, marginRight: 10 },
  backArrow: { color: C.primary, fontSize: 34, lineHeight: 38 },
  headerCopy: { flex: 1 },
  headerTitle: { color: C.primary, fontSize: 20, fontWeight: '700' },
  headerSubtitle: { color: C.muted, fontSize: 13, marginTop: 2 },
  refreshButton: { minWidth: 58, alignItems: 'center', padding: 8 },
  refreshText: { color: C.primary, fontSize: 11, fontWeight: '700' },
  content: { padding: 18, paddingBottom: 30 },
  loader: { marginTop: 32 },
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
  paidValue: { color: C.primary, fontSize: 12, fontWeight: '700' },
  lastDetailRow: { borderBottomWidth: 0 },
  receiptCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 13, paddingBottom: 13, marginBottom: 12 },
  receiptScreen: { flex: 1, backgroundColor: C.background },
  receiptHeader: { minHeight: 76, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border },
  receiptCloseButton: { width: 42, height: 46, alignItems: 'flex-start', justifyContent: 'center', marginRight: 8 },
  receiptCloseText: { color: C.primary, fontSize: 36, lineHeight: 40 },
  receiptHeaderCopy: { flex: 1, marginLeft: 0 },
  receiptHeaderTitle: { color: C.primary, fontSize: 20, lineHeight: 26, fontWeight: '700' },
  receiptScroll: { flex: 1, width: '100%' },
  receiptContent: { width: '100%', alignItems: 'center', paddingHorizontal: 16, paddingTop: 18, paddingBottom: 32 },
  officialReceipt: { alignSelf: 'center', alignItems: 'stretch', width: '100%', maxWidth: 560, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderTopWidth: 4, borderTopColor: C.primary, paddingHorizontal: 18, paddingVertical: 20 },
  receiptBarangay: { alignSelf: 'stretch', color: C.primary, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  receiptBarangayHeading: { alignSelf: 'stretch', textAlign: 'center' },
  receiptSectionHeading: { color: C.primary, fontSize: 14, lineHeight: 20, fontWeight: '800', marginTop: 20, marginBottom: 5, letterSpacing: 0.3, alignSelf: 'stretch' },
  officialReceiptTitle: { color: C.text, fontSize: 17, fontWeight: '800', letterSpacing: 1, textAlign: 'center', marginTop: 8 },
  receiptNumber: { color: C.primary, fontSize: 19, fontWeight: '800', textAlign: 'center', marginTop: 7, letterSpacing: 0.5 },
  receiptRule: { height: 1, backgroundColor: C.border, marginVertical: 15 },
  receiptRow: { width: '100%', paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#EEF0EC', gap: 5 },
  receiptRowLast: { borderBottomWidth: 0 },
  receiptRowLabel: { color: C.muted, fontSize: 12, lineHeight: 18 },
  receiptRowValue: { color: C.text, fontSize: 14, lineHeight: 21, fontWeight: '600', flexShrink: 1 },
  receiptRowValueStrong: { color: C.primary, fontSize: 18, lineHeight: 24, fontWeight: '800' },
  receiptFooter: { color: C.muted, fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 2 },
  receiptActionPrimary: { width: '100%', minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, backgroundColor: C.primary, marginTop: 18 },
  receiptActionPrimaryText: { color: C.white, fontSize: 14, lineHeight: 20, fontWeight: '700', textAlign: 'center' },
  receiptAction: { width: '100%', minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: C.primary, marginTop: 10 },
  receiptActionText: { color: C.primary, fontSize: 14, lineHeight: 20, fontWeight: '700', textAlign: 'center' },
  receiptTitle: { color: C.primary, fontSize: 15, fontWeight: '700', paddingVertical: 12 },
  paymentPendingCard: { backgroundColor: C.white, paddingHorizontal: 13, paddingBottom: 13, marginBottom: 12 },
  paymentFormCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 14, marginBottom: 12 },
  paymentMethods: { gap: 8, marginTop: 12 },
  paymentMethodButton: { minHeight: 42, justifyContent: 'center', borderWidth: 1, borderColor: C.border, paddingHorizontal: 12 },
  paymentMethodSelected: { borderColor: C.primary, backgroundColor: C.sage },
  paymentMethodLabel: { color: C.text, fontSize: 12, fontWeight: '600' },
  paymentMethodLabelSelected: { color: C.primary },
  paymentDetailsCard: { marginTop: 12, padding: 12, backgroundColor: '#F7F9F5', borderWidth: 1, borderColor: C.border, gap: 9 },
  paymentDetailRow: { gap: 2 },
  paymentDetailLabel: { color: C.muted, fontSize: 11, lineHeight: 15 },
  paymentDetailValue: { color: C.text, fontSize: 14, lineHeight: 20, fontWeight: '700' },
  inputLabel: { color: C.text, fontSize: 12, fontWeight: '600', marginTop: 14, marginBottom: 5 },
  paymentInput: { minHeight: 44, borderWidth: 1, borderColor: C.border, paddingHorizontal: 10, color: C.text, fontSize: 13 },
  proofButton: { minHeight: 42, justifyContent: 'center', borderWidth: 1, borderColor: C.border, paddingHorizontal: 10, marginTop: 8 },
  proofButtonText: { color: C.primary, fontSize: 12, fontWeight: '600' },
  paymentProofPreview: { alignItems: 'center', borderWidth: 1, borderColor: C.border, backgroundColor: C.white, padding: 8, marginTop: 10 },
  paymentProofImage: { width: '100%', height: 180 },
  paymentProofName: { alignSelf: 'stretch', color: C.muted, fontSize: 11, marginTop: 6 },
  paymentRejectedText: { color: C.red, fontSize: 12, lineHeight: 18, marginTop: 6 },
  paymentPendingText: { color: C.muted, fontSize: 12, lineHeight: 18 },
  downloadButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primary, marginTop: 13 },
  downloadButtonDisabled: { opacity: 0.65 },
  downloadButtonText: { color: C.white, fontSize: 13, fontWeight: '700' },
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
  secondaryButton: { ...BUTTON_CONTAINER, minHeight: 48, borderWidth: 1, borderColor: C.primary, backgroundColor: C.white, paddingHorizontal: 14 },
  secondaryButtonText: { ...BUTTON_LABEL, color: C.primary, fontSize: 13, fontWeight: '700' },
  emptyState: { alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 20, paddingVertical: 32 },
  emptyTitle: { color: C.text, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyText: { color: C.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6 },
  retryButton: { padding: 10, marginTop: 4 },
  retryText: { color: C.primary, fontSize: 12, fontWeight: '700' },
});