import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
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
  emergency: '#8A3B32',
  emergencyBackground: '#F5E8E4',
};

const CATEGORIES = [
  'All',
  'Emergency Alerts',
  'Class Suspensions',
  'Health Advisories',
  'Community Activities',
  'Clean-up Drives',
  'General Announcements',
];

const SAMPLE_ANNOUNCEMENTS = [
  {
    id: 'sample-alert-01',
    category: 'Emergency Alerts',
    title: 'Sample emergency alert',
    date: 'November 16, 2026',
    summary: 'Placeholder alert to demonstrate urgent notice styling.',
    details: 'This is sample UI content only. It does not describe an active emergency. Check official barangay and municipal channels for current safety instructions.',
  },
  {
    id: 'sample-school-01',
    category: 'Class Suspensions',
    title: 'Sample class suspension notice',
    date: 'November 17, 2026',
    summary: 'Example notice showing where school advisories may appear.',
    details: 'This sample does not announce an actual class suspension. Follow official school and government announcements for verified guidance.',
  },
  {
    id: 'sample-health-01',
    category: 'Health Advisories',
    title: 'Sample community health advisory',
    date: 'November 18, 2026',
    summary: 'Example health information card for the announcements list.',
    details: 'This is placeholder content and is not medical advice or an official health advisory. Confirm current information with the appropriate health office.',
  },
  {
    id: 'sample-community-01',
    category: 'Community Activities',
    title: 'Sample community activity',
    date: 'November 21, 2026',
    summary: 'Example listing for a community activity.',
    details: 'This sample activity and date are not confirmed. No event has been scheduled through this preview.',
  },
  {
    id: 'sample-cleanup-01',
    category: 'Clean-up Drives',
    title: 'Sample neighborhood clean-up drive',
    date: 'November 28, 2026',
    summary: 'Example card showing how clean-up drive information could appear.',
    details: 'This is a sample notice only. Confirm any real clean-up activity with barangay officials before making plans.',
  },
  {
    id: 'sample-general-01',
    category: 'General Announcements',
    title: 'Sample general announcement',
    date: 'December 1, 2026',
    summary: 'Placeholder for general public information.',
    details: 'Sample content only. This is not an official barangay announcement.',
  },
];

function AnnouncementCard({ item, onPress }) {
  const emergency = item.category === 'Emergency Alerts';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onPress(item)}
      style={[styles.card, emergency && styles.emergencyCard]}
    >
      {emergency ? (
        <View style={styles.emergencyBanner}>
          <Text style={styles.emergencyBannerText}>SAMPLE EMERGENCY ALERT</Text>
        </View>
      ) : null}
      <View style={styles.cardContent}>
        <View style={styles.cardTop}>
          <Text style={[styles.categoryLabel, emergency && styles.emergencyText]}>{item.category}</Text>
          <Text style={styles.date}>{item.date}</Text>
        </View>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.summary}>{item.summary}</Text>
        <Text style={styles.detailsLink}>View full announcement ›</Text>
      </View>
    </Pressable>
  );
}

export default function AnnouncementsScreen({ onBack }) {
  const [activeCategory, setActiveCategory] = useState('All');
  const [selectedAnnouncement, setSelectedAnnouncement] = useState(null);
  const announcements = useMemo(
    () => activeCategory === 'All'
      ? SAMPLE_ANNOUNCEMENTS
      : SAMPLE_ANNOUNCEMENTS.filter((item) => item.category === activeCategory),
    [activeCategory],
  );

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.background} />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to home" onPress={onBack} style={styles.backButton}>
          <Text style={styles.backArrow}>‹</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>Announcements</Text>
          <Text style={styles.headerSubtitle}>Indang, Cavite</Text>
        </View>
      </View>

      <View style={styles.sampleNotice}>
        <Text style={styles.sampleNoticeTitle}>Sample content only</Text>
        <Text style={styles.sampleNoticeText}>These notices are examples for the app preview, not official or current announcements.</Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterList}>
        {CATEGORIES.map((category) => {
          const selected = activeCategory === category;
          return (
            <Pressable
              key={category}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setActiveCategory(category)}
              style={[styles.filterChip, selected && styles.filterChipSelected]}
            >
              <Text style={[styles.filterText, selected && styles.filterTextSelected]}>{category}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {announcements.length ? announcements.map((item) => (
          <AnnouncementCard key={item.id} item={item} onPress={setSelectedAnnouncement} />
        )) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No sample announcements</Text>
            <Text style={styles.emptyText}>There are no example notices in this category.</Text>
          </View>
        )}
      </ScrollView>

      <Modal visible={Boolean(selectedAnnouncement)} transparent animationType="slide" onRequestClose={() => setSelectedAnnouncement(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.detailSheet}>
            <View style={styles.sheetTop}>
              <View style={styles.sheetHandle} />
              <Pressable accessibilityRole="button" accessibilityLabel="Close announcement details" onPress={() => setSelectedAnnouncement(null)} style={styles.closeButton}>
                <Text style={styles.closeText}>×</Text>
              </Pressable>
            </View>
            {selectedAnnouncement ? (
              <ScrollView contentContainerStyle={styles.detailContent}>
                {selectedAnnouncement.category === 'Emergency Alerts' ? (
                  <View style={styles.emergencyDetailBanner}><Text style={styles.emergencyBannerText}>SAMPLE EMERGENCY ALERT · NOT ACTIVE</Text></View>
                ) : null}
                <Text style={[styles.categoryLabel, selectedAnnouncement.category === 'Emergency Alerts' && styles.emergencyText]}>{selectedAnnouncement.category}</Text>
                <Text style={styles.detailTitle}>{selectedAnnouncement.title}</Text>
                <Text style={styles.date}>{selectedAnnouncement.date}</Text>
                <Text style={styles.detailBody}>{selectedAnnouncement.details}</Text>
                <View style={styles.detailSampleNotice}>
                  <Text style={styles.detailSampleText}>Sample UI data only. No push notification or official notice was sent.</Text>
                </View>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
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
  sampleNotice: { backgroundColor: C.sage, borderLeftWidth: 4, borderLeftColor: C.gold, paddingHorizontal: 14, paddingVertical: 11, marginHorizontal: 16, marginTop: 14 },
  sampleNoticeTitle: { color: C.primary, fontSize: 13, fontWeight: '700' },
  sampleNoticeText: { color: C.text, fontSize: 12, lineHeight: 17, marginTop: 3 },
  filterList: { paddingHorizontal: 16, paddingVertical: 13, gap: 8 },
  filterChip: { ...BUTTON_CONTAINER, flexShrink: 0, minHeight: 38, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 12 },
  filterChipSelected: { backgroundColor: C.primary, borderColor: C.primary },
  filterText: { color: C.text, fontSize: 12, fontWeight: '600' },
  filterTextSelected: { color: C.white },
  listContent: { paddingHorizontal: 16, paddingBottom: 28 },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, marginBottom: 11 },
  emergencyCard: { borderColor: '#D7A8A0' },
  emergencyBanner: { backgroundColor: C.emergency, paddingHorizontal: 13, paddingVertical: 7 },
  emergencyBannerText: { color: C.white, fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  cardContent: { padding: 14 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  categoryLabel: { color: C.primary, fontSize: 11, fontWeight: '700' },
  emergencyText: { color: C.emergency },
  date: { color: C.muted, fontSize: 11 },
  title: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '700', marginTop: 8 },
  summary: { color: C.muted, fontSize: 13, lineHeight: 19, marginTop: 5 },
  detailsLink: { color: C.primary, fontSize: 12, fontWeight: '700', marginTop: 12 },
  emptyState: { alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 20, paddingVertical: 28, marginTop: 8 },
  emptyTitle: { color: C.text, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  emptyText: { color: C.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 5 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(20, 35, 27, 0.45)', justifyContent: 'flex-end' },
  detailSheet: { maxHeight: '78%', backgroundColor: C.white, borderTopLeftRadius: 12, borderTopRightRadius: 12, paddingHorizontal: 20, paddingTop: 8 },
  sheetTop: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  sheetHandle: { width: 38, height: 4, backgroundColor: C.border },
  closeButton: { ...BUTTON_CONTAINER, position: 'absolute', right: 0, top: 0, width: 42, height: 42 },
  closeText: { color: C.muted, fontSize: 25 },
  detailContent: { paddingTop: 9, paddingBottom: 25 },
  emergencyDetailBanner: { backgroundColor: C.emergency, padding: 9, marginBottom: 14 },
  detailTitle: { color: C.text, fontSize: 21, lineHeight: 27, fontWeight: '700', marginTop: 7 },
  detailBody: { color: C.text, fontSize: 14, lineHeight: 22, marginTop: 18 },
  detailSampleNotice: { backgroundColor: C.sage, padding: 12, marginTop: 20 },
  detailSampleText: { color: C.primary, fontSize: 12, lineHeight: 18, fontWeight: '600' },
});
