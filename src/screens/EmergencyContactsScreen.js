import { Linking, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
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
};

const CATEGORIES = [
  {
    id: 'national',
    title: 'National Emergency Hotline',
    contacts: [{ name: 'National Emergency Hotline', number: '911', address: 'Philippines', hours: '24 hours' }],
  },
  {
    id: 'barangay',
    title: 'Barangay Office',
    contacts: [{ name: 'Barangay Office', number: null, address: null, hours: null }],
  },
  {
    id: 'municipal',
    title: 'Municipal Emergency Services',
    note: 'Numbers listed by the Provincial Government of Cavite for the Municipality of Indang. The directory does not specify departments for these numbers.',
    contacts: [
      { name: 'Indang Municipal Hotline', number: '(046) 404-0183' },
      { name: 'Indang Municipal Hotline', number: '0952-652-9267' },
      { name: 'Indang Municipal Hotline', number: '0969-518-7504' },
      { name: 'Indang Municipal Hotline', number: '0975-031-6822' },
    ],
  },
  {
    id: 'police',
    title: 'Police',
    contacts: [{ name: 'Indang Police', number: null, address: null, hours: null }],
  },
  {
    id: 'fire',
    title: 'Fire Department',
    contacts: [{ name: 'Indang Fire Department', number: null, address: null, hours: null }],
  },
  {
    id: 'health',
    title: 'Health Center or Medical Services',
    contacts: [{ name: 'Indang Health Center / Medical Services', number: null, address: null, hours: null }],
  },
];

const isValidPhone = (phone) => Boolean(phone && /^[+\d\s().-]+$/.test(phone) && phone.replace(/\D/g, '').length >= 3);

function ContactCard({ contact }) {
  const canCall = isValidPhone(contact.number);
  const call = () => {
    const number = contact.number.replace(/[\s().-]/g, '');
    Linking.openURL(`tel:${number}`);
  };

  return (
    <View style={styles.contactCard}>
      <Text style={styles.contactName}>{contact.name}</Text>
      {canCall ? (
        <>
          <Text style={styles.contactNumber}>{contact.number}</Text>
          {contact.address ? <Text style={styles.contactMeta}>Address: {contact.address}</Text> : null}
          {contact.hours ? <Text style={styles.contactMeta}>Hours: {contact.hours}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={`Call ${contact.name} at ${contact.number}`} onPress={call} style={styles.callButton}>
            <Text style={styles.callButtonText}>Call {contact.number}</Text>
          </Pressable>
        </>
      ) : (
        <Text style={styles.unavailable}>Contact information unavailable.</Text>
      )}
    </View>
  );
}

export default function EmergencyContactsScreen({ onBack }) {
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
          <Text style={styles.emergencyTitle}>Immediate danger? Call 911.</Text>
          <Text style={styles.emergencyText}>The National Emergency Hotline is listed first. Use it for urgent police, fire, or medical emergencies.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Call National Emergency Hotline 911" onPress={() => Linking.openURL('tel:911')} style={styles.emergencyButton}>
            <Text style={styles.emergencyButtonText}>Call 911</Text>
          </Pressable>
        </View>

        {CATEGORIES.map((category) => (
          <View key={category.id} style={styles.categorySection}>
            <Text style={styles.categoryTitle}>{category.title}</Text>
            {category.note ? <Text style={styles.categoryNote}>{category.note}</Text> : null}
            {category.contacts.map((contact, index) => (
              <ContactCard key={`${category.id}-${contact.number || index}`} contact={contact} />
            ))}
          </View>
        ))}

        <Text style={styles.sourceNote}>Indang municipal hotline listing source: Provincial Government of Cavite directory. Local category details are shown only when verified.</Text>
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
  emergencyNotice: { backgroundColor: '#F5E8E4', borderWidth: 1, borderColor: '#E7C9C2', borderLeftWidth: 4, borderLeftColor: '#8A3B32', padding: 15, marginBottom: 22 },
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
  callButton: { ...BUTTON_CONTAINER, alignSelf: 'flex-start', minHeight: 42, backgroundColor: C.sage, borderWidth: 1, borderColor: C.primary, paddingHorizontal: 14, marginTop: 10 },
  callButtonText: { ...BUTTON_LABEL, color: C.primary, fontSize: 13, fontWeight: '700' },
  sourceNote: { color: C.muted, fontSize: 11, lineHeight: 16, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 12, marginTop: 3 },
});
