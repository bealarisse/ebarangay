import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { BUTTON_CONTAINER, BUTTON_LABEL } from '../styles/buttonLayout';
import { listEmergencyContacts } from '../services/authApi';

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
};

const NATIONAL_EMERGENCY_NUMBER = '911';
const CATEGORIES = [
  { id: 'barangay', title: 'Barangay Office', category: 'Barangay Office' },
  { id: 'police', title: 'Police', category: 'Police' },
  { id: 'fire', title: 'Fire Department', category: 'Fire' },
  { id: 'health', title: 'Health Center or Medical Services', category: 'Health / Medical' },
  { id: 'other', title: 'Other Emergency Services', category: 'Other' },
];

const isValidPhone = (phone) => Boolean(phone && /^[+\d\s().-]+$/.test(phone) && phone.replace(/\D/g, '').length >= 7);

function ContactCard({ contact }) {
  const canCall = isValidPhone(contact.phone);
  const call = async () => {
    const number = contact.phone.replace(/[\s().-]/g, '');
    try { await Linking.openURL(`tel:${number}`); }
    catch { showAlert('Unable to open dialer', `Please call ${contact.phone} from your phone.`); }
  };

  return (
    <View style={styles.contactCard}>
      <Text style={styles.contactName}>{contact.name}</Text>
      {canCall ? (
        <>
          <Text style={styles.contactNumber}>{contact.phone}</Text>
          {contact.description ? <Text style={styles.contactMeta}>{contact.description}</Text> : null}
          {contact.address ? <Text style={styles.contactMeta}>Address: {contact.address}</Text> : null}
          {contact.hours ? <Text style={styles.contactMeta}>Hours: {contact.hours}</Text> : null}
          {contact.source ? <Text style={styles.contactMeta}>Source: {contact.source}{contact.sourceUrl ? ` (${contact.sourceUrl})` : ''}</Text> : null}
          {contact.verifiedAt ? <Text style={styles.contactMeta}>Last verified: {new Date(contact.verifiedAt).toLocaleDateString()}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={`Call ${contact.name} at ${contact.phone}`} onPress={call} style={styles.callButton}>
            <Text style={styles.callButtonText}>Call {contact.phone}</Text>
          </Pressable>
        </>
      ) : (
        <Text style={styles.unavailable}>Contact information unavailable.</Text>
      )}
    </View>
  );
}

export default function EmergencyContactsScreen({ onBack }) {
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const refresh = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const result = await listEmergencyContacts();
      setContacts(Array.isArray(result.contacts) ? result.contacts : []);
    } catch (error) {
      setLoadError(error.message || 'Unable to load local emergency contacts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    listEmergencyContacts().then((result) => {
      if (active) setContacts(Array.isArray(result.contacts) ? result.contacts : []);
    }).catch((error) => {
      if (active) setLoadError(error.message || 'Unable to load local emergency contacts.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.background} />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to home" onPress={onBack} style={styles.backButton}>
          <Text style={styles.backArrow}>‹</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>Emergency contacts</Text>
          <Text style={styles.headerSubtitle}>Indang, Cavite</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.emergencyNotice}>
          <Text style={styles.emergencyTitle}>Immediate danger? Call {NATIONAL_EMERGENCY_NUMBER}.</Text>
          <Text style={styles.emergencyText}>The National Emergency Hotline is listed first. Use it for urgent police, fire, or medical emergencies.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Call National Emergency Hotline ${NATIONAL_EMERGENCY_NUMBER}`} onPress={async () => { try { await Linking.openURL(`tel:${NATIONAL_EMERGENCY_NUMBER}`); } catch { showAlert('Unable to open dialer', 'Please dial 911 from your phone.'); } }} style={styles.emergencyButton}>
            <Text style={styles.emergencyButtonText}>Call {NATIONAL_EMERGENCY_NUMBER}</Text>
          </Pressable>
        </View>

        {loading ? <View style={styles.state}><ActivityIndicator color={C.primary} /><Text style={styles.stateText}>Loading verified local contacts…</Text></View> : null}
        {!loading && loadError ? <View style={styles.state}><Text style={styles.stateTitle}>Unable to load local contacts</Text><Text style={styles.stateText}>{loadError}</Text><Pressable accessibilityRole="button" onPress={refresh} style={styles.retryButton}><Text style={styles.retryText}>Retry</Text></Pressable></View> : null}
        {CATEGORIES.map((category) => (
          <View key={category.id} style={styles.categorySection}>
            <Text style={styles.categoryTitle}>{category.title}</Text>
            {contacts.filter((contact) => contact.category === category.category).map((contact) => <ContactCard key={contact.id} contact={contact} />)}
            {!loading && !loadError && contacts.every((contact) => contact.category !== category.category) ? <Text style={styles.unavailable}>Contact information is awaiting official verification.</Text> : null}
          </View>
        ))}

        <Text style={styles.sourceNote}>Local contact details are managed by administrators and displayed only after verification. National hotline source: Philippine Government Emergency Hotlines directory (ehotlines.e.gov.ph).</Text>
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
  content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 28 },
  emergencyNotice: { backgroundColor: '#F5E8E4', borderWidth: 1, borderColor: '#E7C9C2', padding: 15, marginBottom: 22 },
  emergencyTitle: { color: '#8A3B32', fontSize: 16, fontWeight: '700' },
  emergencyText: { color: C.text, fontSize: 13, lineHeight: 19, marginTop: 5 },
  emergencyButton: { ...BUTTON_CONTAINER, alignSelf: 'flex-start', minHeight: 44, backgroundColor: '#8A3B32', paddingHorizontal: 20, marginTop: 12 },
  emergencyButtonText: { ...BUTTON_LABEL, color: C.white, fontSize: 14, fontWeight: '700' },
  categorySection: { marginBottom: 20 },
  categoryTitle: { color: C.text, fontSize: 17, lineHeight: 22, fontWeight: '700', marginBottom: 9 },
  categoryNote: { color: C.muted, fontSize: 12, lineHeight: 18, marginBottom: 8 },
  contactCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 14, marginBottom: 8 },
  contactName: { color: C.text, fontSize: 14, fontWeight: '700' },
  contactNumber: { color: C.primary, fontSize: 18, fontWeight: '700', marginTop: 6 },
  contactMeta: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  unavailable: { color: C.muted, fontSize: 13, marginTop: 5 },
  state: { alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 18, marginBottom: 20, gap: 7 },
  stateTitle: { color: C.text, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  stateText: { color: C.muted, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  retryButton: { ...BUTTON_CONTAINER, minHeight: 40, backgroundColor: C.sage, paddingHorizontal: 18, marginTop: 4 },
  retryText: { ...BUTTON_LABEL, color: C.primary, fontWeight: '700' },
  callButton: { ...BUTTON_CONTAINER, alignSelf: 'flex-start', minHeight: 42, backgroundColor: C.sage, borderWidth: 1, borderColor: C.primary, paddingHorizontal: 14, marginTop: 10 },
  callButtonText: { ...BUTTON_LABEL, color: C.primary, fontSize: 13, fontWeight: '700' },
  sourceNote: { color: C.muted, fontSize: 11, lineHeight: 16, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 12, marginTop: 3 },
});