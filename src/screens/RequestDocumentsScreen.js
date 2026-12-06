import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import * as DocumentPicker from 'expo-document-picker';
import { BUTTON_CONTAINER, BUTTON_LABEL } from '../styles/buttonLayout';
import { BottomNavigation } from './HomeScreen';
import { getDocumentCatalog, submitDocumentRequest } from '../services/authApi';
import { isValidPhilippineMobile } from '../utils/validation';

import { showAlert } from '../utils/dialogs';
const C = {
  bg: '#F7F5EC', white: '#FFFFFF', blue: '#244C3B', navy: '#303A35',
  muted: '#5F6A63', border: '#D8DED5', iconBg: '#DCE8DE', teal: '#244C3B',
  mint: '#DCE8DE', active: '#DCE8DE', inactive: '#5F6A63', gold: '#B69A5A',
};

const DOCUMENT_METADATA = [
  { name: 'Barangay Clearance', description: 'For employment and other official transactions.', group: 'Personal documents' },
  { name: 'Certificate of Residency', description: 'Proof of residence in Indang, Cavite.', group: 'Personal documents' },
  { name: 'Indigency Certificate', description: 'For medical, educational or financial assistance.', processingTime: '1–2 working days before confirmation', group: 'Personal documents' },
  { name: 'Business Permit', description: 'For registering or renewing your local business.', group: 'Business documents' },
  { name: 'Solicitation', description: 'Request a solicitation letter for community fundraising or support.', group: 'Personal documents' },
];

const PURPOSES = ['Employment', 'Educational', 'Medical Assistance', 'Financial Assistance', 'Personal Use', 'Business Requirement', 'Other'];
function PageHeader({ onBack }) {
  return (
    <View style={s.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to Home" onPress={onBack} style={s.backButton}>
        <Text style={s.backArrow}>{'\u2039'}</Text>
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
        <View style={s.documentCopy}>
          <Text style={s.documentName}>{document.name}</Text>
          <Text style={s.description}>{document.description}</Text>
        </View>
      </View>
      <View style={s.cardFooter}>
        <View>
          <Text style={s.feeLabel}>Document fee</Text>
          <Text style={[s.fee, document.free && s.freeFee]}>{document.fee}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => onRequest(document)} style={s.requestButton}>
          <Text style={s.requestButtonText}>Request Now</Text>
        </Pressable>
      </View>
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

function formatPeso(value) {
  return `₱${Number(value).toFixed(2)}`;
}

function RequestField({ label, value, onChangeText, placeholder, error, keyboardType = 'default' }) {
  return (
    <View style={s.residentField}>
      <Text style={s.formLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        editable={false}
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

export default function RequestDocumentsScreen({ onBack, onNavigate, authToken, onSubmitted, accountData, requestNotificationCount = 0 }) {
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [purpose, setPurpose] = useState('Employment');
  const [digitalCopy, setDigitalCopy] = useState(false);
  const [resident, setResident] = useState({ fullName: '', mobile: '', address: '' });
  const [attachments, setAttachments] = useState({});
  const [attachmentBusy, setAttachmentBusy] = useState(null);
  const [formErrors, setFormErrors] = useState({});
  const [purposeOpen, setPurposeOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);setCatalogError('');
    try { const result=await getDocumentCatalog(authToken);setCatalog(Array.isArray(result.documents)?result.documents:[]); }
    catch(error){setCatalogError(error.message||'Unable to load current document fees.');}
    finally{setCatalogLoading(false);}
  },[authToken]);
  useEffect(() => {
    let active = true;
    if (!authToken) {
      Promise.resolve().then(() => { if (active) { setCatalogError('Sign in again to view document fees.'); setCatalogLoading(false); } });
      return () => { active = false; };
    }
    getDocumentCatalog(authToken).then((result) => {
      if (active) setCatalog(Array.isArray(result.documents) ? result.documents : []);
    }).catch((error) => {
      if (active) setCatalogError(error.message || 'Unable to load current document fees.');
    }).finally(() => { if (active) setCatalogLoading(false); });
    return () => { active = false; };
  }, [authToken]);
  const documents = useMemo(() => {
    const pricing=new Map((catalog||[]).map((item)=>[item.name,item]));
    return DOCUMENT_METADATA.filter((document)=>pricing.has(document.name)).map((document)=>{
      const fee=pricing.get(document.name);
      return {...document,requirements:Array.isArray(fee.requirements)?fee.requirements:[],processingTime:typeof fee.processingTime==='string'&&fee.processingTime.trim()?fee.processingTime.trim():document.processingTime||null,physicalFeeCents:fee.physicalFeeCents,digitalFeeCents:fee.digitalFeeCents,digitalAvailable:fee.digitalAvailable,fee:formatPeso(fee.physicalFeeCents/100),digitalFee:formatPeso(fee.digitalFeeCents/100),free:fee.physicalFeeCents===0};
    });
  },[catalog]);
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return normalized ? documents.filter((doc) => doc.name.toLowerCase().includes(normalized)) : documents;
  }, [query,documents]);
  const personalDocuments = filtered.filter((doc) => doc.group === 'Personal documents');
  const businessDocuments = filtered.filter((doc) => doc.group === 'Business documents');
  const selectedTotalFeeCents=(selectedDocument?.physicalFeeCents||0)+(digitalCopy&&selectedDocument?.digitalAvailable?selectedDocument.digitalFeeCents:0);

  const openRequest = (document) => {
    setPurpose('Employment');
    setDigitalCopy(false);
    setResident({ fullName: accountData?.fullName || '', mobile: accountData?.contactNumber || '', address: accountData?.address || '' });
    setAttachments({});
    setFormErrors({});
    setPurposeOpen(false);
    setReviewOpen(false);
    setSelectedDocument(document);
  };

  const closeRequest = () => {
    setSelectedDocument(null);
    setPurposeOpen(false);
    setReviewOpen(false);
    setFormErrors({});
    setAttachments({});
  };

  const updateResident = (field, value) => {
    setResident((current) => ({ ...current, [field]: value }));
    if (formErrors[field]) setFormErrors((current) => ({ ...current, [field]: undefined }));
  };

  const pickRequirementFile = async (requirement) => {
    if (attachmentBusy) return;
    setAttachmentBusy(requirement.id);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: requirement.allowedFormats,
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      if (__DEV__) {
        console.info('[Resident document attachment] picker asset', {
          uri: asset.uri,
          uriScheme: typeof asset.uri === 'string' ? asset.uri.split(':', 1)[0] : null,
          mimeType: asset.mimeType || null,
          fileName: asset.name || null,
          fileSizeBytes: asset.size ?? null,
          copyToCacheDirectory: true,
        });
      }
      const fileName = typeof asset.name === 'string' ? asset.name : '';
      if (!fileName) throw new Error('The document picker did not return a file name. Please choose a named file.');
      const extension = fileName.split('.').pop()?.toLowerCase();
      const mimeByExtension = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' };
      const assetMimeType = typeof asset.mimeType === 'string' ? asset.mimeType.toLowerCase() : '';
      const mimeType = requirement.allowedFormats.includes(assetMimeType) ? assetMimeType : mimeByExtension[extension];
      if (!mimeType || !requirement.allowedFormats.includes(mimeType)) {
        showAlert('Unsupported file', `${requirement.name} accepts ${requirement.allowedFormats.map((type) => type === 'application/pdf' ? 'PDF' : type === 'image/png' ? 'PNG' : 'JPG/JPEG').join(', ')} files.`);
        return;
      }
      if (typeof asset.uri !== 'string' || (Platform.OS !== 'web' && !/^(file|content):\/\//i.test(asset.uri))) {
        throw new Error('The document picker returned an invalid file URI. Please try again.');
      }
      const size = Number.isFinite(asset.size) ? asset.size : null;
      if (size !== null && size > requirement.maxFileSizeBytes) {
        showAlert('File size not allowed', `Choose a file smaller than ${(requirement.maxFileSizeBytes / (1024 * 1024)).toFixed(0)} MB.`);
        return;
      }
      let attachmentData;
      if (Platform.OS === 'web') {
        let base64;
        if (asset.base64) base64 = asset.base64.replace(/^data:[^,]*;base64,/i, '');
        else if (asset.file) {
          const bytes = new Uint8Array(await asset.file.arrayBuffer());
          let binary = '';
          for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
          base64 = btoa(binary);
        }
        if (!base64) throw new Error('The selected file was empty or could not be read. Choose another file.');
        const decodedSize = Math.floor(base64.length * 3 / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
        if (decodedSize > requirement.maxFileSizeBytes) {
          showAlert('File size not allowed', `Choose a file smaller than ${(requirement.maxFileSizeBytes / (1024 * 1024)).toFixed(0)} MB.`);
          return;
        }
        attachmentData = { requirementId: requirement.id, name: fileName, mimeType, data: `data:${mimeType};base64,${base64}` };
      } else {
        // DocumentPicker already copies Android content:// documents into app cache
        // when copyToCacheDirectory is true. Keep its URI; don't re-copy or read it
        // through FileSystem, which can fail under Expo Go's Android URI permissions.
        attachmentData = { requirementId: requirement.id, name: fileName, mimeType, uri: asset.uri, size };
      }
      setAttachments((current) => ({ ...current, [requirement.id]: attachmentData }));
      setFormErrors((current) => ({ ...current, [`attachment-${requirement.id}`]: undefined }));
    } catch (error) {
      showAlert('Unable to add attachment', error.message || 'The selected document could not be read. Please try again.');
    } finally {
      setAttachmentBusy(null);
    }
  };

  const reviewRequest = () => {
    const nextErrors = {};
    if (!resident.fullName.trim()) nextErrors.fullName = 'Enter the resident’s full name.';
    if (!isValidPhilippineMobile(resident.mobile)) nextErrors.mobile = 'Enter a valid 11-digit Philippine mobile number.';
    if (!resident.address.trim()) nextErrors.address = 'Enter the resident’s current address.';
    for (const requirement of selectedDocument?.requirements || []) {
      if (requirement.required && !attachments[requirement.id]) nextErrors[`attachment-${requirement.id}`] = `Upload ${requirement.name}.`;
    }
    setFormErrors(nextErrors);
    if (!selectedDocument || !purpose || Object.keys(nextErrors).length > 0) {
      showAlert('Check the request details', 'Complete the required resident information and request choices before reviewing.');
      return;
    }
    setReviewOpen(true);
  };

  const submitRequest = async () => {
    if (!selectedDocument || submitting) return;
    const missingAttachment = selectedDocument.requirements?.find((requirement) => requirement.required && !attachments[requirement.id]);
    if (missingAttachment) {
      showAlert('Required attachment missing', `Upload ${missingAttachment.name} before submitting.`);
      setReviewOpen(false);
      setFormErrors((current) => ({ ...current, [`attachment-${missingAttachment.id}`]: `Upload ${missingAttachment.name}.` }));
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitDocumentRequest(authToken, {
        document: selectedDocument.name,
        residentName: resident.fullName.trim(),
        mobile: resident.mobile.trim(),
        address: resident.address.trim(),
        purpose,
        digitalCopy: selectedDocument.name === 'Solicitation' && digitalCopy,
        attachments: Object.values(attachments),
      });
      closeRequest();
      onSubmitted?.();
      showAlert('Request submitted', `Your request ${result.reference} is awaiting Barangay Admin review. No payment is due now. If approved, payment options will appear in My Requests.`);
    } catch (error) {
      const title = error.category === 'network' ? 'Connection problem'
        : error.category === 'authentication' ? 'Sign-in required'
          : error.category === 'attachment' ? 'Attachment upload failed'
            : error.category === 'server' ? 'Document request service error'
              : error.category === 'validation' ? 'Check request details'
                : 'Unable to submit request';
      showAlert(title, error.message || 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const cancelRequest = () => {
    showAlert('Cancel request?', 'Your entered information will be cleared.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Cancel request', style: 'destructive', onPress: closeRequest },
    ]);
  };

  return (
    <View style={s.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.white} />
      <PageHeader onBack={onBack} />
      <ScrollView style={s.scroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {catalogLoading ? <ActivityIndicator accessibilityLabel="Loading document fees" color={C.blue} style={s.catalogLoading} /> : catalogError ? <View style={s.emptyState}><Text style={s.emptyTitle}>Unable to load current fees</Text><Text style={s.emptyText}>{catalogError}</Text><Pressable accessibilityRole="button" onPress={loadCatalog} style={s.catalogRetry}><Text style={s.catalogRetryText}>Retry</Text></Pressable></View> : null}
        <View style={s.searchBox}>
          <View style={s.searchIcon} accessibilityElementsHidden><View style={s.searchLens} /><View style={s.searchHandle} /></View>
          <TextInput
            accessibilityLabel="Search document type"
            onChangeText={setQuery}
            placeholder="Search document type..."
            placeholderTextColor={C.muted}
            returnKeyType="search"
            style={s.searchInput}
            value={query}
          />
          {query.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} style={s.clearSearchButton}><Text style={s.clearSearch}>{'\u00D7'}</Text></Pressable>}
        </View>

        {!catalogLoading&&!catalogError&&personalDocuments.length > 0 && (
          <View style={s.section}>
            <View style={s.sectionHeader}><Text style={s.sectionTitle}>Personal documents</Text><Text style={s.count}>{personalDocuments.length} {personalDocuments.length === 1 ? 'document' : 'documents'}</Text></View>
            {personalDocuments.map((doc) => <DocumentCard key={doc.name} document={doc} onRequest={openRequest} />)}
          </View>
        )}
        {!catalogLoading&&!catalogError&&businessDocuments.length > 0 && (
          <View style={s.section}>
            <View style={s.sectionHeader}><Text style={s.sectionTitle}>Business documents</Text><Text style={s.count}>{businessDocuments.length} {businessDocuments.length === 1 ? 'document' : 'documents'}</Text></View>
            {businessDocuments.map((doc) => <DocumentCard key={doc.name} document={doc} onRequest={openRequest} />)}
          </View>
        )}
        {!catalogLoading&&!catalogError&&filtered.length === 0 && <View style={s.emptyState}><Text style={s.emptyTitle}>{query?'No documents found':'No document types available'}</Text><Text style={s.emptyText}>{query?'Try another document name.':'The document catalog is currently empty.'}</Text></View>}

      </ScrollView>
      <BottomNavigation active="Documents" onChange={onNavigate} notificationCount={requestNotificationCount} />

      <Modal visible={Boolean(selectedDocument)} transparent animationType="slide" statusBarTranslucent onRequestClose={closeRequest}>
        <View style={s.modalBackdrop}>
          <View style={s.sheet}>
            <View style={s.handle} />
            {reviewOpen ? (
              <>
                <View style={s.sheetHeader}>
                  <View style={s.sheetTitleBlock}><Text style={s.modalTitle}>Review request</Text><Text style={s.modalSubtitle}>Check the details before submitting.</Text></View>
                  <Pressable accessibilityRole="button" accessibilityLabel="Close request form" onPress={closeRequest} style={s.closeButton}><Text style={s.closeText}>{'\u00D7'}</Text></Pressable>
                </View>
                <ScrollView contentContainerStyle={s.sheetContent} showsVerticalScrollIndicator={false}>
                  <View style={s.reviewCard}>
                    <ReviewRow label="Document" value={selectedDocument?.name} />
                    <ReviewRow label="Resident name" value={resident.fullName.trim()} />
                    <ReviewRow label="Contact number" value={resident.mobile.trim()} />
                    <ReviewRow label="Current address" value={resident.address.trim()} />
                    <ReviewRow label="Purpose" value={purpose} />
                    <ReviewRow label="Physical copy" value="Mandatory · Barangay hall pickup" />
                    {selectedDocument?.digitalAvailable ? <ReviewRow label="Digital copy" value={digitalCopy ? `Added · ${selectedDocument.digitalFee}` : 'Not selected'} /> : null}
                    <ReviewRow label="Payment" value="Due only after Admin approval" />
                    <ReviewRow label="Requirements" value={selectedDocument?.requirements?.map((requirement) => `${requirement.name}${requirement.required ? ' (required)' : ' (optional)'}`).join(', ') || 'No requirements configured'} />
                    {selectedDocument?.requirements?.length ? <View style={s.reviewAttachments}>
                      <Text style={s.reviewAttachmentTitle}>Attachments</Text>
                      {selectedDocument.requirements.map((requirement) => attachments[requirement.id] ? <Text key={requirement.id} style={s.reviewAttachmentName}>{requirement.name}: {attachments[requirement.id].name}</Text> : null)}
                    </View> : null}
                    <ReviewRow label="Estimated processing time" value={selectedDocument?.processingTime || '1–2 days'} />
                    <View style={s.reviewDivider} />
                    <ReviewRow label="Fee if approved" value={formatPeso(selectedTotalFeeCents/100)} emphasis />
                  </View>
                  <Text style={s.modalHint}>Submitting this request does not collect payment. If approved, payment methods and the applicable fee will appear in My Requests.</Text>
                  <Pressable accessibilityRole="button" disabled={submitting} onPress={submitRequest} style={[s.reviewEditButton, submitting && s.disabledButton]}>{submitting ? <ActivityIndicator color={C.blue} /> : <Text style={s.reviewEditText}>Submit Request</Text>}</Pressable>
                  <Pressable accessibilityRole="button" onPress={() => setReviewOpen(false)} style={s.reviewEditButton}><Text style={s.reviewEditText}>Edit request</Text></Pressable>
                  <Pressable accessibilityRole="button" onPress={cancelRequest} style={s.cancelButton}><Text style={s.cancelText}>Cancel request</Text></Pressable>
                </ScrollView>
              </>
            ) : (
              <>
                <View style={s.sheetHeader}>
                  <View style={s.sheetTitleBlock}><Text style={s.modalTitle}>Document request</Text><Text style={s.modalSubtitle}>Preview the details before confirming at the barangay office.</Text></View>
                  <Pressable accessibilityRole="button" accessibilityLabel="Close request form" onPress={closeRequest} style={s.closeButton}><Text style={s.closeText}>{'\u00D7'}</Text></Pressable>
                </View>
                <ScrollView contentContainerStyle={s.sheetContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                  <View style={s.selectedDocument}>
                    <View style={s.selectedCopy}>
                      <Text style={s.selectedName}>{selectedDocument?.name}</Text>
                      {selectedDocument?.description ? <Text style={s.selectedDescription}>{selectedDocument.description}</Text> : null}
                      <View style={s.processingEstimate}>
                        <Text style={s.processingLabel}>Estimated processing time</Text>
                        <Text style={s.processing}>{selectedDocument?.processingTime || '1–2 days'}</Text>
                      </View>
                    </View>
                  </View>

                  <View style={s.requirementsNotice}>
                    <Text style={s.requirementsTitle}>Requirements</Text>
                    {selectedDocument?.requirements?.length ? selectedDocument.requirements.map((requirement, index) => <View key={requirement.id} style={[s.requirementRow, index === selectedDocument.requirements.length - 1 && s.requirementRowLast]}>
                      <View style={s.requirementCopy}>
                        <Text style={s.requirementName}>{requirement.name}</Text>
                        {requirement.instructions ? <Text style={s.requirementInstructions}>{requirement.instructions}</Text> : null}
                      </View>
                      <Text style={[s.requirementBadge, requirement.required ? s.requirementBadgeRequired : s.requirementBadgeOptional]}>{requirement.required ? 'Required' : 'Optional'}</Text>
                    </View>) : <Text style={s.requirementsEmpty}>No requirements are configured for this document.</Text>}
                  </View>

                  {selectedDocument?.requirements?.length ? <View style={s.uploadSection}>
                    <Text style={s.uploadSectionTitle}>Required and supporting files</Text>
                    <Text style={s.uploadSectionHint}>Upload the files required for this document. Accepted file types and size limits are shown for each item.</Text>
                    {selectedDocument.requirements.map((requirement) => {
                      const selected = attachments[requirement.id];
                      const label = requirement.name.toLowerCase().includes('government-issued id')
                        ? 'Upload Valid Government-Issued ID'
                        : requirement.name.toLowerCase().includes('supporting') || requirement.name.toLowerCase().includes('brief request details')
                          ? 'Additional Supporting Documents'
                          : `Upload ${requirement.name}`;
                      return <View key={requirement.id} style={s.uploadField}>
                        <Text style={s.formLabel}>{label}{requirement.required ? ' *' : ' (optional)'}</Text>
                        <Text style={s.uploadInstruction}>{requirement.instructions ? `${requirement.instructions} ` : ''}Accepted: {requirement.allowedFormats.map((type) => type === 'application/pdf' ? 'PDF' : type === 'image/png' ? 'PNG' : 'JPG/JPEG').join(', ')} · Max {(requirement.maxFileSizeBytes / (1024 * 1024)).toFixed(0)} MB.</Text>
                        {selected ? <View style={s.selectedFileRow}>
                          <Text numberOfLines={2} style={s.selectedFileName}>{selected.name}</Text>
                          <Pressable accessibilityRole="button" onPress={() => setAttachments((current) => { const next = { ...current }; delete next[requirement.id]; return next; })} style={s.removeFileButton}><Text style={s.removeFileText}>Remove</Text></Pressable>
                        </View> : null}
                        <Pressable accessibilityRole="button" disabled={attachmentBusy !== null} onPress={() => pickRequirementFile(requirement)} style={[s.uploadButton, attachmentBusy === requirement.id && s.disabledButton]}>
                          {attachmentBusy === requirement.id ? <ActivityIndicator color={C.blue} /> : <Text style={s.uploadButtonText}>{selected ? 'Replace file' : 'Choose file'}</Text>}
                        </Pressable>
                        {formErrors[`attachment-${requirement.id}`] ? <Text style={s.fieldError}>{formErrors[`attachment-${requirement.id}`]}</Text> : null}
                      </View>;
                    })}
                  </View> : null}

                  <Text style={[s.formLabel, s.residentSectionTitle]}>Resident information</Text>
                  <Text style={s.residentSectionHint}>These details come from your verified resident account.</Text>
                  <RequestField label="Verified resident name" value={resident.fullName} onChangeText={(value) => updateResident('fullName', value)} placeholder="Name from verified profile" error={formErrors.fullName} />
                  <RequestField label="Verified mobile number" value={resident.mobile} onChangeText={(value) => updateResident('mobile', value)} placeholder="Mobile number from verified profile" keyboardType="phone-pad" error={formErrors.mobile} />
                  <RequestField label="Verified address" value={resident.address} onChangeText={(value) => updateResident('address', value)} placeholder="Address from verified profile" error={formErrors.address} />

                  <Text style={s.formLabel}>Purpose</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Purpose: ${purpose}`} onPress={() => setPurposeOpen((open) => !open)} style={s.dropdown}>
                    <Text style={s.dropdownValue}>{purpose}</Text><Text style={s.dropdownChevron}>{purposeOpen ? '\u2303' : '\u2304'}</Text>
                  </Pressable>
                  {purposeOpen && <View style={s.purposeOptions}>{PURPOSES.map((option) => <Pressable key={option} accessibilityRole="button" onPress={() => { setPurpose(option); setPurposeOpen(false); }} style={s.purposeOption}><Text style={[s.purposeOptionText, purpose === option && s.purposeOptionSelected]}>{option}</Text>{purpose === option && <Text style={s.optionCheck}>{'\u2713'}</Text>}</Pressable>)}</View>}

                  <Text style={[s.formLabel, s.fulfillmentLabel]}>Order options</Text>
                  <View style={s.cashMethodCard}><Text style={s.paymentName}>Physical Copy</Text><Text style={s.paymentDetail}>Collect your printed document at the barangay hall.</Text></View>
                  {selectedDocument?.digitalAvailable ? (
                    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: digitalCopy }} onPress={() => setDigitalCopy((value) => !value)} style={[s.cashMethodCard, digitalCopy && s.optionSelectedCard]}>
                      <Text style={s.paymentName}>{digitalCopy ? '✓' : '☐'}  Add digital copy · {selectedDocument.digitalFee}</Text><Text style={s.paymentDetail}>Optional PDF copy. Extra charge is shown in the total before confirmation.</Text>
                    </Pressable>
                  ) : null}

                  <View style={s.totalDivider} />
                  <View style={s.paymentSummary}>
                    <ReviewRow label="Selected document" value={selectedDocument?.name} />
                    <ReviewRow label="Fee if approved" value={formatPeso(selectedTotalFeeCents/100)} />
                    <View style={s.reviewDivider} />
                    <ReviewRow label="Payment due now" value={formatPeso(0)} emphasis />
                  </View>
                  <Text style={s.totalCaption}>Payment is requested only after Admin approval.</Text>
                  <Text style={s.processingNotice}>Estimated processing time: {selectedDocument?.processingTime || '1–2 days'}.</Text>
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
  screen: { flex: 1, backgroundColor: C.bg, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0 },
  header: { backgroundColor: C.white, minHeight: 100, paddingHorizontal: 25, paddingTop: 12, paddingBottom: 17, flexDirection: 'row', alignItems: 'center' },
  backButton: { ...BUTTON_CONTAINER, height: 44, width: 44, borderRadius: 7, backgroundColor: C.iconBg, marginRight: 12 },
  backArrow: { color: C.blue, fontSize: 32, lineHeight: 35, marginTop: -3 },
  headerCopy: { flex: 1 },
  pageTitle: { color: C.blue, fontSize: 21, lineHeight: 26, fontWeight: '700' },
  pageSubtitle: { color: C.muted, fontSize: 12, marginTop: 2 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 32 },
  searchBox: { minHeight: 52, flexDirection: 'row', alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 13, marginBottom: 19 },
  searchIcon: { width: 30, height: 28, alignItems: 'center', justifyContent: 'center', marginRight: 5 },
  searchLens: { width: 15, height: 15, borderRadius: 8, borderWidth: 2, borderColor: C.muted, position: 'absolute', top: 3, left: 4 },
  searchHandle: { width: 9, height: 2, backgroundColor: C.muted, position: 'absolute', top: 19, left: 18, transform: [{ rotate: '45deg' }] },
  searchInput: { flex: 1, minWidth: 0, color: C.navy, fontSize: 15, paddingVertical: 0, textAlignVertical: 'center' },
  clearSearchButton: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center', marginRight: -5 },
  clearSearch: { color: C.muted, fontSize: 23, lineHeight: 27 },
  section: { marginBottom: 20 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 11 },
  sectionTitle: { color: C.navy, fontSize: 18, fontWeight: '700' },
  count: { color: C.muted, fontSize: 13 },
  documentCard: { width: '100%', backgroundColor: C.white, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 13, marginBottom: 11 },
  documentInfo: { flexDirection: 'row', alignItems: 'flex-start', minWidth: 0 },
  documentIconBox: { width: 42, height: 42, borderRadius: 7, backgroundColor: C.iconBg, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  documentIcon: { color: C.blue, fontSize: 23, fontWeight: '600' },
  documentCopy: { flex: 1, minWidth: 0, paddingTop: 1 },
  documentName: { color: C.navy, fontSize: 17, lineHeight: 21, fontWeight: '700' },
  description: { color: C.muted, fontSize: 14, lineHeight: 20, marginTop: 3 },
  cardFooter: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 9, marginTop: 12 },
  feeLabel: { color: C.muted, fontSize: 12, marginBottom: 1 },
  fee: { color: C.blue, fontSize: 19, lineHeight: 23, fontWeight: '700' },
  freeFee: { color: C.teal },
  requestButton: { ...BUTTON_CONTAINER, minWidth: 132, height: 44, borderRadius: 9, backgroundColor: C.blue, paddingHorizontal: 14 },
  requestButtonText: { ...BUTTON_LABEL, color: C.white, fontSize: 14, fontWeight: '600' },
  emptyState: { alignItems: 'center', paddingVertical: 35 },
  catalogLoading: { marginTop: 24, marginBottom: 16 },
  catalogRetry: { padding: 12, marginTop: 5 },
  catalogRetryText: { color: C.blue, fontSize: 13, fontWeight: '700' },
  emptyTitle: { color: C.navy, fontSize: 17, fontWeight: '700' },
  emptyText: { color: C.muted, fontSize: 14, marginTop: 5 },
  requirementsNotice: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 9, padding: 13, marginBottom: 15 },
  requirementsTitle: { color: C.navy, fontSize: 15, fontWeight: '700', marginBottom: 3 },
  requirementRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.border },
  requirementRowLast: { borderBottomWidth: 0, paddingBottom: 2 },
  requirementCopy: { flex: 1, minWidth: 0 },
  requirementName: { color: C.navy, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  requirementInstructions: { color: C.muted, fontSize: 11, lineHeight: 15, marginTop: 2 },
  requirementBadge: { fontSize: 10, lineHeight: 14, fontWeight: '700', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 10, overflow: 'hidden' },
  requirementBadgeRequired: { color: C.blue, backgroundColor: C.iconBg },
  requirementBadgeOptional: { color: C.muted, backgroundColor: C.bg },
  requirementsEmpty: { color: C.muted, fontSize: 12, lineHeight: 17, marginTop: 4 },
  uploadSection: { borderWidth: 1, borderColor: C.border, borderRadius: 9, padding: 12, marginBottom: 15, backgroundColor: C.white },
  uploadSectionTitle: { color: C.navy, fontSize: 14, fontWeight: '700' },
  uploadSectionHint: { color: C.muted, fontSize: 11, lineHeight: 16, marginTop: 4, marginBottom: 5 },
  uploadField: { marginTop: 10 },
  uploadInstruction: { color: C.muted, fontSize: 11, lineHeight: 16, marginTop: -3, marginBottom: 7 },
  selectedFileRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: C.iconBg, paddingHorizontal: 10, paddingVertical: 8, marginBottom: 7 },
  selectedFileName: { color: C.navy, fontSize: 12, flex: 1 },
  removeFileButton: { padding: 5 },
  removeFileText: { color: '#8A3B32', fontSize: 12, fontWeight: '700' },
  uploadButton: { minHeight: 42, borderWidth: 1, borderStyle: 'dashed', borderColor: C.blue, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, backgroundColor: '#F8FAF7' },
  uploadButtonText: { color: C.blue, fontSize: 13, fontWeight: '700' },
  reviewAttachments: { paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.border },
  reviewAttachmentTitle: { color: C.muted, fontSize: 12, fontWeight: '600' },
  reviewAttachmentName: { color: C.navy, fontSize: 13, marginTop: 4 },
  residentSectionTitle: { marginTop: 0 },
  residentSectionHint: { color: C.muted, fontSize: 12, lineHeight: 17, marginTop: -3, marginBottom: 6 },
  residentField: { marginBottom: 10 },
  residentInput: { minHeight: 48, borderWidth: 1, borderColor: C.border, borderRadius: 7, backgroundColor: C.white, paddingHorizontal: 12, color: C.navy, fontSize: 14 },
  inputError: { borderColor: '#8A3B32' },
  fieldError: { color: '#8A3B32', fontSize: 12, lineHeight: 16, marginTop: 4 },
  processingNotice: { color: C.muted, fontSize: 12, lineHeight: 17, marginBottom: 12 },
  paymentDocument: { backgroundColor: C.iconBg, padding: 13, marginBottom: 14 },
  paymentDocumentLabel: { color: C.muted, fontSize: 11 },
  paymentDocumentName: { color: C.blue, fontSize: 16, fontWeight: '700', marginTop: 3 },
  paymentSummary: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 13, paddingVertical: 4 },
  paymentSectionTitle: { color: C.navy, fontSize: 14, fontWeight: '700', marginTop: 18 },
  paymentSelectedMethod: { color: C.blue, fontSize: 16, fontWeight: '700', marginTop: 5 },
  paymentMethodHelp: { color: C.muted, fontSize: 12, lineHeight: 17, marginTop: 4 },
  cashMethodCard: { borderWidth: 1, borderColor: C.border, backgroundColor: C.white, padding: 13, marginBottom: 8 },
  disabledButton: { opacity: 0.65 },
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
  selectedDocument: { borderRadius: 9, backgroundColor: C.iconBg, flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 14, paddingVertical: 12, marginBottom: 15 },
  selectedIconBox: { width: 28, alignItems: 'center', marginRight: 10, marginTop: 2 },
  selectedIcon: { color: C.blue, fontSize: 20 },
  selectedCopy: { flex: 1 },
  selectedName: { color: C.blue, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  selectedDescription: { color: C.muted, fontSize: 12, lineHeight: 17, marginTop: 2 },
  processingEstimate: { marginTop: 8 },
  processingLabel: { color: C.muted, fontSize: 10, lineHeight: 14, fontWeight: '700' },
  processing: { color: C.navy, fontSize: 12, lineHeight: 17, fontWeight: '600', marginTop: 1 },
  formLabel: { color: C.navy, fontSize: 15, fontWeight: '700', marginBottom: 8 },
  dropdown: { height: 52, borderWidth: 1, borderColor: C.border, borderRadius: 7, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dropdownValue: { color: C.navy, fontSize: 15 },
  dropdownChevron: { color: C.muted, fontSize: 24, lineHeight: 26 },
  purposeOptions: { marginTop: 5, borderWidth: 1, borderColor: C.border, borderRadius: 7, overflow: 'hidden', backgroundColor: C.white },
  purposeOption: { minHeight: 42, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  purposeOptionText: { color: C.navy, fontSize: 14 },
  purposeOptionSelected: { color: C.blue, fontWeight: '700' },
  optionCheck: { color: C.blue, fontSize: 17, fontWeight: '700' },
  optionSelectedCard: { backgroundColor: C.iconBg, borderWidth: 2, borderColor: C.blue },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: C.inactive, alignItems: 'center', justifyContent: 'center' },
  radioSelected: { borderColor: C.blue, borderWidth: 2 },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: C.blue },
  paymentLabel: { marginTop: 18 },
  paymentCard: { height: 58, borderWidth: 1, borderColor: C.border, borderRadius: 7, backgroundColor: C.white, marginBottom: 8, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center' },
  paymentName: { color: C.navy, fontSize: 15, fontWeight: '600' },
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