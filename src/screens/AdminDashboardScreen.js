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

const SUMMARY = [
  { label: 'Pending document requests', value: '04', tone: 'gold' },
  { label: 'Approved requests', value: '08', tone: 'green' },
  { label: 'Rejected requests', value: '01', tone: 'red' },
  { label: 'New incident reports', value: '03', tone: 'gold' },
  { label: 'Published announcements', value: '06', tone: 'green' },
];

function SummaryCard({ item }) {
  const tone = item.tone === 'red' ? C.red : item.tone === 'gold' ? '#806521' : C.primary;
  const background = item.tone === 'red' ? '#F5E8E4' : item.tone === 'gold' ? '#F2EBD8' : C.sage;
  return (
    <View style={styles.summaryCard}>
      <View style={[styles.summaryAccent, { backgroundColor: tone }]} />
      <View style={styles.summaryCopy}>
        <Text style={[styles.summaryValue, { color: tone }]}>{item.value}</Text>
        <Text style={styles.summaryLabel}>{item.label}</Text>
        <Text style={[styles.sampleTag, { backgroundColor: background, color: tone }]}>SAMPLE</Text>
      </View>
    </View>
  );
}

function SectionHeader({ title }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
}

export default function AdminDashboardScreen({ onLogout }) {
  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={C.primary} />
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.brand}>e-Barangay</Text>
          <Text style={styles.location}>Indang, Cavite · Admin preview</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={onLogout} style={styles.logoutButton}>
          <Text style={styles.logoutText}>Log out</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.previewNotice}>
          <Text style={styles.previewTitle}>Sample admin dashboard</Text>
          <Text style={styles.previewText}>All figures and lists below are illustrative UI data. They are not real barangay statistics or records. Admin access is not authenticated.</Text>
        </View>

        <Text style={styles.greeting}>Dashboard</Text>
        <Text style={styles.subtitle}>Administrative overview · Sample data</Text>

        <View style={styles.summaryGrid}>
          {SUMMARY.map((item) => <SummaryCard key={item.label} item={item} />)}
        </View>

        <SectionHeader title="Recent activity preview" />
        <View style={styles.listCard}>
          <View style={styles.recordRow}>
            <View style={styles.recordCopy}><Text style={styles.recordTitle}>Document request review queue</Text><Text style={styles.recordMeta}>Sample admin activity · Preview only</Text></View>
            <Text style={styles.recordStatus}>SAMPLE</Text>
          </View>
          <View style={styles.recordRow}>
            <View style={styles.recordCopy}><Text style={styles.recordTitle}>Incident report updates</Text><Text style={styles.recordMeta}>Sample admin activity · Preview only</Text></View>
            <Text style={styles.recordStatus}>SAMPLE</Text>
          </View>
          <View style={[styles.recordRow, styles.lastRecordRow]}>
            <View style={styles.recordCopy}><Text style={styles.recordTitle}>Community notices and events</Text><Text style={styles.recordMeta}>Sample admin activity · Preview only</Text></View>
            <Text style={styles.recordStatus}>SAMPLE</Text>
          </View>
        </View>

        <View style={styles.footerNote}>
          <Text style={styles.footerText}>Use the tabs below to manage sample requests, incident reports, announcements, and calendar events. Changes are not connected to barangay records.</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  header: { minHeight: 82, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: C.primary, paddingHorizontal: 20 },
  headerCopy: { flex: 1 },
  brand: { color: C.white, fontSize: 20, fontWeight: '700' },
  location: { color: '#E1E8E2', fontSize: 12, marginTop: 3 },
  logoutButton: { ...BUTTON_CONTAINER, minHeight: 42, paddingHorizontal: 12, borderWidth: 1, borderColor: '#9FB5A6' },
  logoutText: { ...BUTTON_LABEL, color: C.white, fontSize: 13, fontWeight: '700' },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 30 },
  previewNotice: { backgroundColor: C.sage, borderLeftWidth: 4, borderLeftColor: C.gold, padding: 13, marginBottom: 20 },
  previewTitle: { color: C.primary, fontSize: 13, fontWeight: '700' },
  previewText: { color: C.text, fontSize: 12, lineHeight: 18, marginTop: 4 },
  greeting: { color: C.text, fontSize: 25, fontWeight: '700' },
  subtitle: { color: C.muted, fontSize: 13, marginTop: 4, marginBottom: 14 },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9, marginBottom: 22 },
  summaryCard: { width: '48.5%', minHeight: 106, flexDirection: 'row', backgroundColor: C.white, borderWidth: 1, borderColor: C.border },
  summaryAccent: { width: 4 },
  summaryCopy: { flex: 1, padding: 10 },
  summaryValue: { fontSize: 23, lineHeight: 27, fontWeight: '700' },
  summaryLabel: { color: C.text, fontSize: 11, lineHeight: 15, fontWeight: '600', marginTop: 3 },
  sampleTag: { alignSelf: 'flex-start', overflow: 'hidden', fontSize: 8, lineHeight: 11, fontWeight: '700', paddingHorizontal: 5, marginTop: 5 },
  sectionHeader: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, marginBottom: 8 },
  sectionTitle: { flex: 1, color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  listCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 12, marginBottom: 15 },
  recordRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: C.border, paddingVertical: 9, gap: 8 },
  lastRecordRow: { borderBottomWidth: 0 },
  recordCopy: { flex: 1 },
  recordTitle: { color: C.text, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  recordMeta: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 3 },
  recordStatus: { color: C.primary, backgroundColor: C.sage, fontSize: 9, fontWeight: '700', paddingHorizontal: 6, paddingVertical: 4 },
  sampleInline: { color: C.primary, backgroundColor: C.sage, fontSize: 8, fontWeight: '700', paddingHorizontal: 5, paddingVertical: 4 },
  footerNote: { backgroundColor: '#F2EBD8', borderLeftWidth: 3, borderLeftColor: C.gold, padding: 11, marginTop: 3 },
  footerText: { color: C.muted, fontSize: 11, lineHeight: 16 },
});
