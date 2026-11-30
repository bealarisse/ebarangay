import { Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';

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
  { key: 'pendingRequests', label: 'Pending document requests', tone: 'gold' },
  { key: 'approvedRequests', label: 'Approved requests', tone: 'green' },
  { key: 'pendingResidentAccounts', label: 'Pending Resident Accounts', tone: 'gold' },
  { key: 'newIncidentReports', label: 'New incident reports', tone: 'gold' },
  { key: 'publishedAnnouncements', label: 'Published announcements', tone: 'green' },
];

function SummaryCard({ item, value, onPress }) {
  const tone = item.tone === 'red' ? C.red : item.tone === 'gold' ? '#806521' : C.primary;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${item.label}`} onPress={onPress} style={({ pressed }) => [styles.summaryCard, pressed && styles.cardPressed]}>
      <View style={styles.summaryCopy}>
      <Text style={[styles.summaryValue, { color: tone }]}>{Number.isFinite(Number(value)) ? Number(value) : 0}</Text>
        <Text style={styles.summaryLabel}>{item.label}</Text>
      </View>
    </Pressable>
  );
}

function SectionHeader({ title, onViewAll }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Pressable accessibilityRole="button" onPress={onViewAll} hitSlop={8} style={styles.viewAllButton}>
        <Text style={styles.viewAllText}>View All</Text>
      </Pressable>
    </View>
  );
}

export default function AdminDashboardScreen({ onViewAll, onActivityPress, onCardPress, onSettingsPress, summaryCounts = {}, recentActivities = [], loadError = '' }) {
  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={C.primary} />
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.brand}>e-Barangay</Text>
          <Text style={styles.location}>Indang, Cavite · Administration</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Open Admin Settings" onPress={onSettingsPress} hitSlop={10} style={styles.settingsButton}>
          <Text style={styles.settingsIcon}>⚙</Text>
        </Pressable>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.greeting}>Dashboard</Text>
        <Text style={styles.subtitle}>Administrative overview</Text>
        {loadError ? <Text accessibilityRole="alert" style={styles.loadError}>{loadError}</Text> : null}

        <View style={styles.summaryGrid}>
          {SUMMARY.map((item) => <SummaryCard key={item.key} item={item} value={summaryCounts[item.key]} onPress={() => onCardPress?.(item.label)} />)}
        </View>

        <SectionHeader title="Recent activity preview" onViewAll={onViewAll} />
        <View style={styles.listCard}>
          {recentActivities.map((item, index) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`View details for ${item.title}`}
              onPress={() => onActivityPress?.(item.id)}
              style={({ pressed }) => [styles.recordRow, index === recentActivities.length - 1 && styles.lastRecordRow, pressed && styles.recordPressed]}
            >
              <View style={styles.recordCopy}><Text style={styles.recordTitle}>{item.title}</Text>{item.meta ? <Text style={styles.recordMeta}>{item.meta}</Text> : null}</View>
              {item.status ? <Text style={styles.recordStatus}>{item.status}</Text> : null}
            </Pressable>
          ))}
          {!recentActivities.length ? <View style={styles.emptyActivity}><Text style={styles.emptyActivityText}>No recent activity available.</Text></View> : null}
        </View>

      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  scroll: { flex: 1, backgroundColor: C.background },
  header: { minHeight: 82, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: C.primary, paddingHorizontal: 20 },
  headerCopy: { flex: 1 },
  settingsButton: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  settingsIcon: { color: C.white, fontSize: 22 },
  brand: { color: C.white, fontSize: 20, fontWeight: '700' },
  location: { color: '#E1E8E2', fontSize: 12, marginTop: 3 },
  content: { flexGrow: 1, backgroundColor: C.background, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 30 },
  greeting: { color: C.text, fontSize: 25, fontWeight: '700' },
  subtitle: { color: C.muted, fontSize: 13, marginTop: 4, marginBottom: 14 },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9, marginBottom: 22 },
  summaryCard: { width: '48.5%', minHeight: 106, flexDirection: 'row', backgroundColor: C.white, borderWidth: 1, borderColor: C.border },
  cardPressed: { opacity: 0.78 },
  summaryCopy: { flex: 1, padding: 10 },
  summaryValue: { fontSize: 23, lineHeight: 27, fontWeight: '700' },
  summaryLabel: { color: C.text, fontSize: 11, lineHeight: 15, fontWeight: '600', marginTop: 3 },
  sectionHeader: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, marginBottom: 8 },
  sectionTitle: { flex: 1, color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  viewAllButton: { paddingVertical: 7, paddingLeft: 10 },
  viewAllText: { color: C.primary, fontSize: 12, fontWeight: '700' },
  listCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 12, marginBottom: 15 },
  recordRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: C.border, paddingVertical: 9, gap: 8 },
  lastRecordRow: { borderBottomWidth: 0 },
  recordCopy: { flex: 1 },
  recordTitle: { color: C.text, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  recordMeta: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 3 },
  recordStatus: { color: C.primary, backgroundColor: C.sage, fontSize: 9, fontWeight: '700', paddingHorizontal: 6, paddingVertical: 4 },
  recordPressed: { backgroundColor: '#F3F6F1' },
  emptyActivity: { minHeight: 66, justifyContent: 'center', paddingVertical: 12 },
  emptyActivityText: { color: C.muted, fontSize: 12 },
  loadError: { color: C.red, fontSize: 12, marginBottom: 12 },
});
