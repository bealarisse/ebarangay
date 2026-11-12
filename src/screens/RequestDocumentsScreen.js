import { useMemo, useState } from 'react';
import {
  Alert,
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
  bg: '#F7F5EC', white: '#FFFFFF', blue: '#244C3B', navy: '#303A35',
  muted: '#5F6A63', border: '#D8DED5', iconBg: '#DCE8DE', teal: '#244C3B',
  mint: '#DCE8DE', active: '#DCE8DE', inactive: '#5F6A63', gold: '#B69A5A',
};

const DOCUMENTS = [
  { name: 'Barangay Clearance', description: 'For employment and other official transactions.', requirements: ['Valid government-issued ID', 'Proof of residency'], fee: '₱50.00', icon: '▤', group: 'Personal documents', processing: 'Typical estimate: 1–2 working days after approval' },
  { name: 'Certificate of Residency', description: 'Proof of residence in Indang, Cavite.', requirements: ['Valid government-issued ID', 'Proof of residency'], fee: '₱30.00', icon: '⌂', group: 'Personal documents', processing: 'Typical estimate: 1–2 working days after approval' },
  { name: 'Indigency Certificate', description: 'For medical, educational or financial assistance.', requirements: ['Valid government-issued ID', 'Supporting documents for stated purpose may be requested'], fee: '₱0.00', icon: '♡', group: 'Personal documents', processing: 'Typical estimate: 1–2 working days after approval', free: true },
  { name: 'Business Permit', description: 'For registering or renewing your local business.', requirements: ['Business registration documents', 'Valid government-issued ID'], fee: '₱200.00', icon: '⌂', group: 'Business documents', processing: 'Typical estimate: 3–5 working days after approval' },
];

const PURPOSES = ['Employment', 'Educational', 'Medical Assistance', 'Financial Assistance', 'Personal Use', 'Business Requirement', 'Other'];
const FULFILLMENT_OPTIONS = [
  { name: 'Digital PDF Copy', detail: 'Download in the app', icon: '↓' },
  { name: 'Physical Pickup', detail: 'Collect at barangay hall', icon: '▣' },
];
const PAYMENT_OPTIONS = [
  { name: 'GCash', detail: 'E-wallet preference' },
  { name: 'Maya', detail: 'E-wallet preference' },
  { name: 'Debit Card', detail: 'Card preference' },
];

function PageHeader({ onBack }) {
  return (
    <View style={s.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to Home" onPress={onBack} style={s.backButton}>
        <Text style={s.backArrow}>â€¹</Text>
      </Pressable>
      <View style={s.headerCopy}>
        <Text style={s.pageTitle}>Request documents</Text>
        <Text style={s.pageSubtitle}>Indang, Cavite</Text>
      </View>
    </View>
  );
}

function DocumentCard({ document, onRequest }) {
  return (
    <View style={s.documentCard}>
      <View style={s.documentInfo}>
        <View style={s.documentIconBox}><Text style={s.documentIcon}>{document.icon}</Text></View>
        <View style={s.documentCopy}>
          <Text style={s.documentName}>{document.name}</Text>
          <Text style={s.description}>{document.description}</Text>
        </View>
      </View>
      <View style={s.cardFooter}>
        <View>
          <Text style={s.feeLabel}>Sample document fee</Text>
          <Text style={[s.fee, document.free && s.freeFee]}>{document.fee}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => onRequest(document)} style={s.requestButton}>
          <Text style={s.requestButtonText}>Request Now</Text>
        </Pressable>
      </View>
    </View>
  );
}

function BottomNavigation({ onNavigate }) {
  const tabs = [
    { title: 'Home', icon: '⌂' }, { title: 'Services', icon: '▦', active: true },
    { title: 'Requests', icon: '▤' }, { title: 'News', icon: '⚑' },
  ];
  return (
    <View style={s.bottomBar}>
      {tabs.map((tab) => (
        <Pressable key={tab.title} accessibilityRole="button" onPress={() => onNavigate(tab.title)} style={[s.tab, tab.active && s.activeTab]}>
          <Text style={[s.tabIcon, tab.active && s.activeTabText]}>{tab.icon}</Text>
          <Text style={[s.tabLabel, tab.active && s.activeTabText]}>{tab.title}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function ReviewRow({ label, value, emphasis }) {
  return (
    <View style={s.reviewRow}>
      <Text style={s.reviewLabel}>{label}</Text>
      <Text style={[s.reviewValue, emphasis && s.reviewAmount]}>{value}</Text>
    </View>
  );
}

function sampleAmount(value) {
  const amount = Number(String(value || '').replace(/[^\d.]/g, '')) || 0;
  return amount.toFixed(2);
}

function formatPeso(value) {
  return `₱${Number(value).toFixed(2)}`;
}

function RequestField({ label, value, onChangeText, placeholder, error, keyboardType = 'default' }) {
  return (
    <View style={s.residentField}>
      <Text style={s.formLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize={keyboardType === 'email-address' ? 'none' : 'words'}
        keyboardType={keyboardType}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.muted}
        style={[s.residentInput, error && s.inputError]}
        value={value}
      />
      {error ? <Text style={s.fieldError}>{error}</Text> : null}
    </View>
  );
}

export default function RequestDocumentsScreen({ onBack, onNavigate }) {
  const [query, setQuery] = useState('');
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [purpose, setPurpose] = useState('Employment');
  const [fulfillment, setFulfillment] = useState('Digital PDF Copy');
  const [paymentMethod, setPaymentMethod] = useState(null);
  const [resident, setResident] = useState({ fullName: '', mobile: '', address: '' });
  const [formErrors, setFormErrors] = useState({});
  const [purposeOpen, setPurposeOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [paymentReviewOpen, setPaymentReviewOpen] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState('');
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return normalized ? DOCUMENTS.filter((doc) => doc.name.toLowerCase().includes(normalized)) : DOCUMENTS;
  }, [query]);
  const personalDocuments = filtered.filter((doc) => doc.group === 'Personal documents');
  const businessDocuments = filtered.filter((doc) => doc.group === 'Business documents');

  const openRequest = (document) => {
    // TODO: Connect resident information
    // TODO: Submit document request to backend
    setPurpose('Employment');
    setFulfillment('Digital PDF Copy');
    setPaymentMethod(null);
    setResident({ fullName: '', mobile: '', address: '' });
    setFormErrors({});
    setPurposeOpen(false);
    setReviewOpen(false);
    setPaymentReviewOpen(false);
    setPaymentStatus('');
    setSelectedDocument(document);
  };

  const closeRequest = () => {
    setSelectedDocument(null);
    setPurposeOpen(false);
    setReviewOpen(false);
    setPaymentReviewOpen(false);
    setPaymentStatus('');
    setFormErrors({});
  };

  const updateResident = (field, value) => {
    setResident((current) => ({ ...current, [field]: value }));
    if (formErrors[field]) setFormErrors((current) => ({ ...current, [field]: undefined }));
  };

  const reviewRequest = () => {
    const nextErrors = {};
    if (!resident.fullName.trim()) nextErrors.fullName = 'Enter the resident’s full name.';
    if (!/^\+?[\d\s()-]{7,20}$/.test(resident.mobile.trim())) nextErrors.mobile = 'Enter a valid contact number.';
    if (!resident.address.trim()) nextErrors.address = 'Enter the resident’s current address.';
    setFormErrors(nextErrors);
    if (!selectedDocument || !purpose || !fulfillment || Object.keys(nextErrors).length > 0) {
      Alert.alert('Check the request details', 'Complete the required resident information and request choices before reviewing.');
      return;
    }
    setReviewOpen(true);
  };

  const submitRequest = () => {
    Alert.alert(
      'Submission unavailable',
      'Your request has not been sent. Online submission is not available because the barangay backend is not connected. Your entries remain on this review screen.',
      [{ text: 'OK' }],
    );
  };

  const showPaymentUnavailable = () => {
    setPaymentStatus('unavailable');
  };

  const cancelRequest = () => {
    Alert.alert('Cancel request?', 'Your entered information will be cleared.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Cancel request', style: 'destructive', onPress: closeRequest },
    ]);
  };

  return (
    <View style={s.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.white} />
      <PageHeader onBack={onBack} />
      <ScrollView style={s.scroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={s.searchBox}>
          <Text style={s.searchIcon}>âŒ•</Text>
          <TextInput
            accessibilityLabel="Search document type"
            onChangeText={setQuery}
            placeholder="Search document type..."
            placeholderTextColor={C.muted}
            returnKeyType="search"
            style={s.searchInput}
            value={query}
          />
          {query.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')}><Text style={s.clearSearch}>Ã—</Text></Pressable>}
        </View>

        <View style={s.intro}>
          <Text style={s.introTitle}>A little less paperwork.</Text>
          <Text style={s.introText}>Choose a document to review a sample request.</Text>
        </View>

        <View style={s.statusNotice}>
          <Text style={s.statusTitle}>Request status and history</Text>
          <Text style={s.statusText}>Not connected in this preview. Contact your barangay office to submit and track a request.</Text>
        </View>

        {personalDocuments.length > 0 && (
          <View style={s.section}>
            <View style={s.sectionHeader}><Text style={s.sectionTitle}>Personal documents</Text><Text style={s.count}>{personalDocuments.length} {personalDocuments.length === 1 ? 'document' : 'documents'}</Text></View>
            {personalDocuments.map((doc) => <DocumentCard key={doc.name} document={doc} onRequest={openRequest} />)}
          </View>
        )}
        {businessDocuments.length > 0 && (
          <View style={s.section}>
            <View style={s.sectionHeader}><Text style={s.sectionTitle}>Business documents</Text><Text style={s.count}>{businessDocuments.length} {businessDocuments.length === 1 ? 'document' : 'documents'}</Text></View>
            {businessDocuments.map((doc) => <DocumentCard key={doc.name} document={doc} onRequest={openRequest} />)}
          </View>
        )}
        {filtered.length === 0 && <View style={s.emptyState}><Text style={s.emptyTitle}>No documents found</Text><Text style={s.emptyText}>Try another document name.</Text></View>}

        <View style={s.feeNotice}>
          <Text style={s.infoIcon}>â“˜</Text>
          <Text style={s.feeNoticeText}>Fees shown are sample values and must be confirmed with your barangay office. Requests and payments are not submitted in this preview.</Text>
        </View>
      </ScrollView>
      <BottomNavigation onNavigate={onNavigate} />

      <Modal visible={Boolean(selectedDocument)} transparent animationType="slide" statusBarTranslucent onRequestClose={closeRequest}>
        <View style={s.modalBackdrop}>
          <View style={s.sheet}>
            <View style={s.handle} />
            {reviewOpen ? paymentReviewOpen ? (
              <>
                <View style={s.sheetHeader}>
                  <View style={s.sheetTitleBlock}><Text style={s.modalTitle}>Payment review</Text><Text style={s.modalSubtitle}>Sample amounts only · payment is not available</Text></View>
                  <Pressable accessibilityRole="button" accessibilityLabel="Close payment review" onPress={closeRequest} style={s.closeButton}><Text style={s.closeText}>Ã—</Text></Pressable>
                </View>
                <ScrollView contentContainerStyle={s.sheetContent} showsVerticalScrollIndicator={false}>
                  <View style={s.paymentDocument}>
                    <Text style={s.paymentDocumentLabel}>Document</Text>
                    <Text style={s.paymentDocumentName}>{selectedDocument?.name}</Text>
                  </View>

                  <View style={s.paymentSummary}>
                    <ReviewRow label="Sample document fee" value={selectedDocument?.fee} />
                    <ReviewRow label="Additional charges (sample)" value="₱0.00" />
                    <View style={s.reviewDivider} />
                    <ReviewRow label="Total sample amount" value={formatPeso(sampleAmount(selectedDocument?.fee))} emphasis />
                  </View>

                  <Text style={s.paymentSectionTitle}>Selected payment preference</Text>
                  <Text style={s.paymentSelectedMethod}>{paymentMethod || 'No method selected'}</Text>
                  <Text style={s.paymentMethodHelp}>GCash and Maya are preference examples only. No payment provider or credential form is connected.</Text>

                  {paymentStatus === 'unavailable' ? (
                    <View accessibilityLiveRegion="polite" style={s.paymentStatusNotice}>
                      <Text style={s.paymentStatusTitle}>Payment not processed</Text>
                      <Text style={s.paymentStatusText}>Actual payment processing is not available. No payment was made and no transaction was created.</Text>
                    </View>
                  ) : (
                    <View style={s.paymentNoticeBox}>
                      <Text style={s.paymentNoticeTitle}>Payment processing unavailable</Text>
                      <Text style={s.paymentNoticeBody}>All amounts are sample values until confirmed by the barangay. This frontend preview has no payment gateway.</Text>
                    </View>
                  )}

                  <Pressable accessibilityRole="button" onPress={showPaymentUnavailable} style={s.modalButton}>
                    <Text style={s.modalButtonText}>Show Payment Status</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => { setPaymentReviewOpen(false); setPaymentStatus(''); }} style={s.reviewEditButton}>
                    <Text style={s.reviewEditText}>Back to request review</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => { setReviewOpen(false); setPaymentReviewOpen(false); setPaymentStatus(''); }} style={s.reviewEditButton}>
                    <Text style={s.reviewEditText}>Edit request</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={cancelRequest} style={s.cancelButton}><Text style={s.cancelText}>Cancel request</Text></Pressable>
                </ScrollView>
              </>
            ) : (
              <>
                <View style={s.sheetHeader}>
                  <View style={s.sheetTitleBlock}><Text style={s.modalTitle}>Review sample request</Text><Text style={s.modalSubtitle}>This preview does not submit a request or payment.</Text></View>
                  <Pressable accessibilityRole="button" accessibilityLabel="Close request form" onPress={closeRequest} style={s.closeButton}><Text style={s.closeText}>Ã—</Text></Pressable>
                </View>
                <ScrollView contentContainerStyle={s.sheetContent} showsVerticalScrollIndicator={false}>
                  <View style={s.reviewCard}>
                    <ReviewRow label="Document" value={selectedDocument?.name} />
                    <ReviewRow label="Resident name" value={resident.fullName.trim()} />
                    <ReviewRow label="Contact number" value={resident.mobile.trim()} />
                    <ReviewRow label="Current address" value={resident.address.trim()} />
                    <ReviewRow label="Purpose" value={purpose} />
                    <ReviewRow label="Fulfillment" value={fulfillment} />
                    <ReviewRow label="Payment preference" value={paymentMethod || 'Not selected'} />
                    <ReviewRow label="Requirements" value={selectedDocument?.requirements?.join(', ')} />
                    <ReviewRow label="Processing time" value={selectedDocument?.processing} />
                    <View style={s.reviewDivider} />
                    <ReviewRow label="Sample fee" value={selectedDocument?.fee} emphasis />
                  </View>
                  <Text style={s.modalHint}>This is a review preview. No request has been sent and the sample fee and processing estimate must be confirmed with the barangay office.</Text>
                  <Pressable accessibilityRole="button" onPress={() => setPaymentReviewOpen(true)} style={s.modalButton}><Text style={s.modalButtonText}>Review Payment</Text></Pressable>
                  <Pressable accessibilityRole="button" onPress={submitRequest} style={s.reviewEditButton}><Text style={s.reviewEditText}>Submit Request</Text></Pressable>
                  <Pressable accessibilityRole="button" onPress={() => setReviewOpen(false)} style={s.reviewEditButton}><Text style={s.reviewEditText}>Edit request</Text></Pressable>
                  <Pressable accessibilityRole="button" onPress={cancelRequest} style={s.cancelButton}><Text style={s.cancelText}>Cancel request</Text></Pressable>
                </ScrollView>
              </>
            ) : (
              <>
                <View style={s.sheetHeader}>
                  <View style={s.sheetTitleBlock}><Text style={s.modalTitle}>Document request</Text><Text style={s.modalSubtitle}>Preview the details before confirming at the barangay office.</Text></View>
                  <Pressable accessibilityRole="button" accessibilityLabel="Close request form" onPress={closeRequest} style={s.closeButton}><Text style={s.closeText}>Ã—</Text></Pressable>
                </View>
                <ScrollView contentContainerStyle={s.sheetContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                  <View style={s.selectedDocument}>
                    <View style={s.selectedIconBox}><Text style={s.selectedIcon}>{selectedDocument?.icon}</Text></View>
                    <View style={s.selectedCopy}><Text style={s.selectedName}>{selectedDocument?.name}</Text><Text style={s.processing}>{selectedDocument?.processing}</Text></View>
                  </View>

                  <View style={s.requirementsNotice}>
                    <Text style={s.requirementsTitle}>Before applying</Text>
                    <Text style={s.requirementsText}>Sample requirements for {selectedDocument?.name}:</Text>
                    {selectedDocument?.requirements?.map((requirement) => <Text key={requirement} style={s.requirementItem}>• {requirement}</Text>)}
                    <Text style={s.requirementsFootnote}>Requirements, fees, and processing times are examples. Confirm them with the barangay office.</Text>
                  </View>

                  <Text style={[s.formLabel, s.residentSectionTitle]}>Resident information</Text>
                  <Text style={s.residentSectionHint}>Enter the details of the person requesting this document.</Text>
                  <RequestField label="Full name *" value={resident.fullName} onChangeText={(value) => updateResident('fullName', value)} placeholder="First, middle, and last name" error={formErrors.fullName} />
                  <RequestField label="Mobile number *" value={resident.mobile} onChangeText={(value) => updateResident('mobile', value)} placeholder="09XX XXX XXXX" keyboardType="phone-pad" error={formErrors.mobile} />
                  <RequestField label="Current address *" value={resident.address} onChangeText={(value) => updateResident('address', value)} placeholder="House no., street, barangay, municipality" error={formErrors.address} />

                  <Text style={s.formLabel}>Purpose</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Purpose: ${purpose}`} onPress={() => setPurposeOpen((open) => !open)} style={s.dropdown}>
                    <Text style={s.dropdownValue}>{purpose}</Text><Text style={s.dropdownChevron}>{purposeOpen ? 'âŒƒ' : 'âŒ„'}</Text>
                  </Pressable>
                  {purposeOpen && <View style={s.purposeOptions}>{PURPOSES.map((option) => <Pressable key={option} accessibilityRole="button" onPress={() => { setPurpose(option); setPurposeOpen(false); }} style={s.purposeOption}><Text style={[s.purposeOptionText, purpose === option && s.purposeOptionSelected]}>{option}</Text>{purpose === option && <Text style={s.optionCheck}>âœ“</Text>}</Pressable>)}</View>}

                  <Text style={[s.formLabel, s.fulfillmentLabel]}>Fulfillment</Text>
                  <View style={s.fulfillmentRow}>{FULFILLMENT_OPTIONS.map((option) => {
                    const selected = fulfillment === option.name;
                    return <Pressable key={option.name} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => setFulfillment(option.name)} style={[s.fulfillmentCard, selected && s.optionSelectedCard]}>
                      <Text style={[s.fulfillmentIcon, !selected && s.unselectedIcon]}>{option.icon}</Text><View style={[s.radio, s.fulfillmentRadio, selected && s.radioSelected]}>{selected && <View style={s.radioDot} />}</View>
                      <Text style={s.fulfillmentName}>{option.name}</Text><Text style={s.optionDetail}>{option.detail}</Text>
                    </Pressable>;
                  })}</View>

                  <Text style={[s.formLabel, s.paymentLabel]}>Payment preference (optional)</Text>
                  {PAYMENT_OPTIONS.map((option) => {
                    const selected = paymentMethod === option.name;
                    return <Pressable key={option.name} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => setPaymentMethod(option.name)} style={[s.paymentCard, selected && s.optionSelectedCard]}>
                      <View style={[s.radio, selected && s.radioSelected]}>{selected && <View style={s.radioDot} />}</View><Text style={s.paymentName}>{option.name}</Text><Text style={s.paymentDetail}>{option.detail}</Text>
                    </Pressable>;
                  })}

                  <View style={s.totalDivider} />
                  <View style={s.totalRow}><View><Text style={s.totalTitle}>Sample fee</Text><Text style={s.totalCaption}>Illustration only · Confirm locally</Text></View><Text style={s.totalAmount}>{selectedDocument?.fee}</Text></View>
                  <Text style={s.paymentNotice}>Payment options are a visual preview only. No e-wallet or card payment is connected.</Text>
                  <Text style={s.processingNotice}>{selectedDocument?.processing}. This is a sample estimate, not a guaranteed timeframe.</Text>
                  <Pressable accessibilityRole="button" onPress={reviewRequest} style={s.proceedButton}><Text style={s.proceedText}>Review Request</Text></Pressable>
                  <Pressable accessibilityRole="button" onPress={cancelRequest} style={s.cancelButton}><Text style={s.cancelText}>Cancel request</Text></Pressable>
                </ScrollView>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  header: { backgroundColor: C.white, minHeight: 100, paddingHorizontal: 25, paddingTop: 12, paddingBottom: 17, flexDirection: 'row', alignItems: 'center' },
  backButton: { ...BUTTON_CONTAINER, height: 44, width: 44, borderRadius: 7, backgroundColor: C.iconBg, marginRight: 12 },
  backArrow: { color: C.blue, fontSize: 32, lineHeight: 35, marginTop: -3 },
  headerCopy: { flex: 1 },
  pageTitle: { color: C.blue, fontSize: 21, lineHeight: 26, fontWeight: '700' },
  pageSubtitle: { color: C.muted, fontSize: 12, marginTop: 2 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 25, paddingTop: 24, paddingBottom: 24 },
  searchBox: { minHeight: 54, flexDirection: 'row', alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 7, paddingHorizontal: 15 },
  searchIcon: { color: C.muted, fontSize: 25, width: 33 },
  searchInput: { flex: 1, color: C.navy, fontSize: 15, paddingVertical: 0 },
  clearSearch: { color: C.muted, fontSize: 24, paddingLeft: 8 },
  intro: { marginTop: 20, marginBottom: 23 },
  introTitle: { color: C.navy, fontSize: 27, lineHeight: 33, fontWeight: '700' },
  introText: { color: C.muted, fontSize: 15, marginTop: 5 },
  statusNotice: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderLeftWidth: 3, borderLeftColor: C.gold, padding: 13, marginBottom: 19 },
  statusTitle: { color: C.navy, fontSize: 14, fontWeight: '700' },
  statusText: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  section: { marginBottom: 20 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 11 },
  sectionTitle: { color: C.navy, fontSize: 18, fontWeight: '700' },
  count: { color: C.muted, fontSize: 13 },
  documentCard: { backgroundColor: C.white, borderRadius: 8, borderWidth: 1, borderColor: C.border, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 14, marginBottom: 12 },
  documentInfo: { flexDirection: 'row', alignItems: 'flex-start' },
  documentIconBox: { width: 42, height: 42, borderRadius: 7, backgroundColor: C.iconBg, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  documentIcon: { color: C.blue, fontSize: 23, fontWeight: '600' },
  documentCopy: { flex: 1, paddingTop: 1 },
  documentName: { color: C.navy, fontSize: 17, lineHeight: 21, fontWeight: '700' },
  description: { color: C.muted, fontSize: 14, lineHeight: 20, marginTop: 3 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 11 },
  feeLabel: { color: C.muted, fontSize: 12, marginBottom: 1 },
  fee: { color: C.blue, fontSize: 19, lineHeight: 23, fontWeight: '700' },
  freeFee: { color: C.teal },
  requestButton: { ...BUTTON_CONTAINER, width: 142, height: 45, borderRadius: 7, backgroundColor: C.blue },
  requestButtonText: { ...BUTTON_LABEL, color: C.white, fontSize: 14, fontWeight: '600' },
  emptyState: { alignItems: 'center', paddingVertical: 35 },
  emptyTitle: { color: C.navy, fontSize: 17, fontWeight: '700' },
  emptyText: { color: C.muted, fontSize: 14, marginTop: 5 },
  feeNotice: { minHeight: 60, flexDirection: 'row', alignItems: 'center', backgroundColor: C.mint, borderLeftWidth: 3, borderLeftColor: C.gold, paddingHorizontal: 14, paddingVertical: 11, marginTop: 0, marginBottom: 2 },
  infoIcon: { width: 24, color: C.teal, fontSize: 16, fontWeight: '700' },
  feeNoticeText: { flex: 1, color: C.teal, fontSize: 12, lineHeight: 18, paddingLeft: 2 },
  requirementsNotice: { backgroundColor: C.bg, borderLeftWidth: 3, borderLeftColor: C.gold, padding: 12, marginBottom: 16 },
  requirementsTitle: { color: C.navy, fontSize: 14, fontWeight: '700' },
  requirementsText: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  requirementItem: { color: C.navy, fontSize: 12, lineHeight: 18, marginTop: 3 },
  requirementsFootnote: { color: C.muted, fontSize: 11, lineHeight: 16, marginTop: 7 },
  residentSectionTitle: { marginTop: 0 },
  residentSectionHint: { color: C.muted, fontSize: 12, lineHeight: 17, marginTop: -3, marginBottom: 6 },
  residentField: { marginBottom: 10 },
  residentInput: { minHeight: 48, borderWidth: 1, borderColor: C.border, borderRadius: 7, backgroundColor: C.white, paddingHorizontal: 12, color: C.navy, fontSize: 14 },
  inputError: { borderColor: '#8A3B32' },
  fieldError: { color: '#8A3B32', fontSize: 12, lineHeight: 16, marginTop: 4 },
  paymentNotice: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 3, marginBottom: 12 },
  processingNotice: { color: C.muted, fontSize: 12, lineHeight: 17, marginBottom: 12 },
  paymentDocument: { backgroundColor: C.iconBg, padding: 13, marginBottom: 14 },
  paymentDocumentLabel: { color: C.muted, fontSize: 11 },
  paymentDocumentName: { color: C.blue, fontSize: 16, fontWeight: '700', marginTop: 3 },
  paymentSummary: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 13, paddingVertical: 4 },
  paymentSectionTitle: { color: C.navy, fontSize: 14, fontWeight: '700', marginTop: 18 },
  paymentSelectedMethod: { color: C.blue, fontSize: 16, fontWeight: '700', marginTop: 5 },
  paymentMethodHelp: { color: C.muted, fontSize: 12, lineHeight: 17, marginTop: 4 },
  paymentNoticeBox: { backgroundColor: '#F2EBD8', borderLeftWidth: 3, borderLeftColor: C.gold, padding: 12, marginTop: 16 },
  paymentNoticeTitle: { color: C.navy, fontSize: 13, fontWeight: '700' },
  paymentNoticeBody: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  paymentStatusNotice: { backgroundColor: '#F5E8E4', borderLeftWidth: 3, borderLeftColor: '#8A3B32', padding: 12, marginTop: 16 },
  paymentStatusTitle: { color: '#8A3B32', fontSize: 13, fontWeight: '700' },
  paymentStatusText: { color: C.navy, fontSize: 12, lineHeight: 18, marginTop: 4 },
  bottomBar: { minHeight: 82, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 8, flexDirection: 'row', backgroundColor: C.white, borderTopWidth: 1, borderColor: '#E7ECF2' },
  tab: { flex: 1, minWidth: 0, flexShrink: 1, borderRadius: 6, alignItems: 'center', justifyContent: 'center', gap: 2 },
  activeTab: { backgroundColor: C.active },
  tabIcon: { color: C.inactive, fontSize: 23, lineHeight: 27 },
  tabLabel: { color: C.inactive, fontSize: 12 },
  activeTabText: { color: C.blue, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(25, 40, 65, 0.50)', justifyContent: 'flex-end' },
  sheet: { width: '100%', maxHeight: '92%', backgroundColor: C.white, borderTopLeftRadius: 12, borderTopRightRadius: 12, paddingTop: 10, paddingBottom: 16, overflow: 'hidden' },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: '#E2E8F0', alignSelf: 'center', marginBottom: 13 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingBottom: 15 },
  sheetTitleBlock: { flex: 1 },
  modalTitle: { color: C.navy, fontSize: 23, lineHeight: 28, fontWeight: '700' },
  modalSubtitle: { color: C.muted, fontSize: 14, marginTop: 3 },
  closeButton: { ...BUTTON_CONTAINER, width: 44, height: 44, borderRadius: 7, backgroundColor: C.bg, marginLeft: 10 },
  closeText: { color: C.muted, fontSize: 25, lineHeight: 29 },
  sheetContent: { paddingHorizontal: 24, paddingBottom: 22 },
  selectedDocument: { minHeight: 66, borderRadius: 7, backgroundColor: C.iconBg, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, marginBottom: 18 },
  selectedIconBox: { width: 28, alignItems: 'center', marginRight: 10 },
  selectedIcon: { color: C.blue, fontSize: 20 },
  selectedCopy: { flex: 1 },
  selectedName: { color: C.blue, fontSize: 16, lineHeight: 20, fontWeight: '700' },
  processing: { color: C.muted, fontSize: 12, marginTop: 2 },
  formLabel: { color: C.navy, fontSize: 15, fontWeight: '700', marginBottom: 8 },
  dropdown: { height: 52, borderWidth: 1, borderColor: C.border, borderRadius: 7, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dropdownValue: { color: C.navy, fontSize: 15 },
  dropdownChevron: { color: C.muted, fontSize: 24, lineHeight: 26 },
  purposeOptions: { marginTop: 5, borderWidth: 1, borderColor: C.border, borderRadius: 7, overflow: 'hidden', backgroundColor: C.white },
  purposeOption: { minHeight: 42, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  purposeOptionText: { color: C.navy, fontSize: 14 },
  purposeOptionSelected: { color: C.blue, fontWeight: '700' },
  optionCheck: { color: C.blue, fontSize: 17, fontWeight: '700' },
  fulfillmentLabel: { marginTop: 18 },
  fulfillmentRow: { flexDirection: 'row', gap: 12 },
  fulfillmentCard: { flex: 1, height: 110, borderWidth: 1, borderColor: C.border, borderRadius: 7, backgroundColor: C.white, padding: 11, justifyContent: 'flex-end' },
  optionSelectedCard: { backgroundColor: C.iconBg, borderWidth: 2, borderColor: C.blue },
  fulfillmentIcon: { position: 'absolute', top: 12, left: 12, color: C.blue, fontSize: 19, fontWeight: '700' },
  fulfillmentRadio: { position: 'absolute', top: 11, right: 11 },
  unselectedIcon: { color: C.inactive },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: C.inactive, alignItems: 'center', justifyContent: 'center' },
  radioSelected: { borderColor: C.blue, borderWidth: 2 },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: C.blue },
  fulfillmentName: { color: C.navy, fontSize: 14, fontWeight: '700', marginTop: 8 },
  optionDetail: { color: C.muted, fontSize: 12, marginTop: 3 },
  paymentLabel: { marginTop: 18 },
  paymentCard: { height: 58, borderWidth: 1, borderColor: C.border, borderRadius: 7, backgroundColor: C.white, marginBottom: 8, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center' },
  paymentName: { color: C.navy, fontSize: 15, fontWeight: '600', marginLeft: 12, flex: 1 },
  paymentDetail: { color: C.muted, fontSize: 12 },
  totalDivider: { height: 1, backgroundColor: C.border, marginTop: 12, marginBottom: 11 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 11 },
  totalTitle: { color: C.navy, fontSize: 15, fontWeight: '700' },
  totalCaption: { color: C.muted, fontSize: 12, marginTop: 3 },
  totalAmount: { color: C.blue, fontSize: 25, lineHeight: 30, fontWeight: '700' },
  proceedButton: { ...BUTTON_CONTAINER, height: 54, borderRadius: 7, backgroundColor: C.blue },
  proceedText: { ...BUTTON_LABEL, color: C.white, fontSize: 16, fontWeight: '700' },
  reviewCard: { borderRadius: 7, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg, padding: 16 },
  reviewRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, gap: 14 },
  reviewLabel: { color: C.muted, fontSize: 14 },
  reviewValue: { flexShrink: 1, color: C.navy, fontSize: 14, fontWeight: '600', textAlign: 'right' },
  reviewDivider: { height: 1, backgroundColor: C.border, marginVertical: 3 },
  reviewAmount: { color: C.blue, fontSize: 20, fontWeight: '700' },
  modalHint: { color: C.muted, fontSize: 14, lineHeight: 20, marginTop: 14 },
  modalButton: { ...BUTTON_CONTAINER, height: 48, borderRadius: 7, backgroundColor: C.blue, marginTop: 20 },
  modalButtonText: { ...BUTTON_LABEL, color: C.white, fontSize: 15, fontWeight: '700' },
  reviewEditButton: { ...BUTTON_CONTAINER, minHeight: 48, borderWidth: 1, borderColor: C.blue, marginTop: 10 },
  reviewEditText: { ...BUTTON_LABEL, color: C.blue, fontSize: 15, fontWeight: '700' },
  cancelButton: { ...BUTTON_CONTAINER, minHeight: 44, marginTop: 5 },
  cancelText: { ...BUTTON_LABEL, color: C.muted, fontSize: 14, fontWeight: '600' },
});
