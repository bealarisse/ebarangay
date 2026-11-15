import { useMemo, useRef, useState } from 'react';
import { Modal, PanResponder, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { BUTTON_CONTAINER } from '../styles/buttonLayout';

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
    status: 'Sample / Preview',
    summary: 'Placeholder alert to demonstrate urgent notice styling.',
    details: 'This is sample UI content only. It does not describe an active emergency. Check official barangay and municipal channels for current safety instructions.',
    instructions: 'Call 911 for urgent emergencies. This sample is not an active emergency notice.',
    attachments: [],
  },
  {
    id: 'sample-school-01',
    category: 'Class Suspensions',
    title: 'Sample class suspension notice',
    date: 'November 17, 2026',
    status: 'Sample / Preview',
    summary: 'Example notice showing where school advisories may appear.',
    details: 'This sample does not announce an actual class suspension. Follow official school and government announcements for verified guidance.',
  },
  {
    id: 'sample-health-01',
    category: 'Health Advisories',
    title: 'Sample community health advisory',
    date: 'November 18, 2026',
    status: 'Sample / Preview',
    summary: 'Example health information card for the announcements list.',
    details: 'This is placeholder content and is not medical advice or an official health advisory. Confirm current information with the appropriate health office.',
  },
  {
    id: 'sample-community-01',
    category: 'Community Activities',
    title: 'Sample community activity',
    date: 'November 21, 2026',
    status: 'Sample / Preview',
    summary: 'Example listing for a community activity.',
    details: 'This sample activity and date are not confirmed. No event has been scheduled through this preview.',
  },
  {
    id: 'sample-cleanup-01',
    category: 'Clean-up Drives',
    title: 'Sample neighborhood clean-up drive',
    date: 'November 28, 2026',
    status: 'Sample / Preview',
    summary: 'Example card showing how clean-up drive information could appear.',
    details: 'This is a sample notice only. Confirm any real clean-up activity with barangay officials before making plans.',
  },
  {
    id: 'sample-general-01',
    category: 'General Announcements',
    title: 'Sample general announcement',
    date: 'December 1, 2026',
    status: 'Sample / Preview',
    summary: 'Placeholder for general public information.',
    details: 'Sample content only. This is not an official barangay announcement.',
  },
];

function statusStyle(status) {
  if (status === 'Active') return styles.statusActive;
  if (status === 'Upcoming') return styles.statusUpcoming;
  if (status === 'Expired') return styles.statusExpired;
  return styles.statusPreview;
}

function StatusBadge({ status }) {
  return <Text style={[styles.statusBadge, statusStyle(status)]}>{status || 'Sample / Preview'}</Text>;
}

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
          <StatusBadge status={item.status} />
        </View>
        <Text style={styles.date}>{item.date}</Text>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.summary}>{item.summary}</Text>
        <Text style={styles.detailsLink}>View full announcement {'\u203A'}</Text>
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
  const closeDetails = () => setSelectedAnnouncement(null);
  const sheetPanResponder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) => gesture.dy > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderRelease: (_event, gesture) => { if (gesture.dy > 70) closeDetails(); },
  })).current;

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.background} />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to home" onPress={onBack} style={styles.backButton}>
          <Text style={styles.backArrow}>{'\u2039'}</Text>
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

      <ScrollView horizontal style={styles.filterScroll} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterList}>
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
              <Text numberOfLines={1} style={[styles.filterText, selected && styles.filterTextSelected]}>{category}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView style={styles.mainScroll} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {announcements.length ? announcements.map((item) => (
          <AnnouncementCard key={item.id} item={item} onPress={setSelectedAnnouncement} />
        )) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No announcements available</Text>
            <Text style={styles.emptyText}>There are currently no announcements under this category.</Text>
          </View>
        )}
      </ScrollView>

      <Modal visible={Boolean(selectedAnnouncement)} transparent animationType="slide" statusBarTranslucent onRequestClose={closeDetails}>
        <View style={styles.modalBackdrop}>
          <View style={styles.detailSheet}>
            <View style={styles.sheetTop} {...sheetPanResponder.panHandlers}>
              <View style={styles.sheetHandle} />
              <Pressable accessibilityRole="button" accessibilityLabel="Close announcement details" onPress={closeDetails} style={styles.closeButton}>
                <Text style={styles.closeText}>{'\u00D7'}</Text>
              </Pressable>
            </View>
            {selectedAnnouncement ? (
              <ScrollView style={styles.detailScroll} contentContainerStyle={styles.detailContent} showsVerticalScrollIndicator>
                {selectedAnnouncement.category === 'Emergency Alerts' ? (
                  <View style={styles.emergencyDetailBanner}><Text style={styles.emergencyBannerText}>SAMPLE EMERGENCY ALERT</Text></View>
                ) : null}
                <View style={styles.detailStatusRow}><Text style={[styles.categoryLabel, selectedAnnouncement.category === 'Emergency Alerts' && styles.emergencyText]}>{selectedAnnouncement.category}</Text><StatusBadge status={selectedAnnouncement.status} /></View>
                <Text style={styles.detailTitle}>{selectedAnnouncement.title}</Text>
                <Text style={styles.date}>{selectedAnnouncement.date}</Text>
                <Text style={styles.detailBody}>{selectedAnnouncement.details}</Text>
                {selectedAnnouncement.instructions ? <View style={styles.instructionsBlock}><Text style={styles.detailSectionTitle}>Instructions</Text><Text style={styles.detailSectionText}>{selectedAnnouncement.instructions}</Text></View> : null}
                {selectedAnnouncement.attachments?.length ? <View style={styles.attachmentsBlock}><Text style={styles.detailSectionTitle}>Attachments</Text>{selectedAnnouncement.attachments.map((attachment, index) => { const label = typeof attachment === 'string' ? attachment : attachment.name || attachment.label || attachment.title || 'Attachment'; return <Text key={`${label}-${index}`} style={styles.detailSectionText}>{label}</Text>; })}</View> : null}
                <View style={styles.detailSampleNotice}>
                  <Text style={styles.detailSampleText}>Sample announcement for preview purposes.</Text>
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
  filterScroll: { height: 52, flexGrow: 0, flexShrink: 0 },
  filterList: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 9, gap: 7 },
  filterChip: { ...BUTTON_CONTAINER, flexShrink: 0, height: 34, minHeight: 34, borderRadius: 17, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 12 },
  filterChipSelected: { backgroundColor: C.primary, borderColor: C.primary },
  filterText: { color: C.text, fontSize: 12, fontWeight: '600' },
  filterTextSelected: { color: C.white },
  mainScroll: { flex: 1 },
  listContent: { paddingHorizontal: 16, paddingBottom: 28 },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, marginBottom: 11 },
  emergencyCard: { borderColor: '#D7A8A0' },
  emergencyBanner: { backgroundColor: C.emergency, paddingHorizontal: 13, paddingVertical: 7 },
  emergencyBannerText: { color: C.white, fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  cardContent: { padding: 14 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  categoryLabel: { color: C.primary, fontSize: 11, fontWeight: '700', flex: 1, flexShrink: 1 },
  statusBadge: { overflow: 'hidden', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, fontSize: 10, lineHeight: 13, fontWeight: '700', flexShrink: 0 },
  statusActive: { color: C.emergency, backgroundColor: C.emergencyBackground },
  statusUpcoming: { color: '#775C16', backgroundColor: '#F5EBCB' },
  statusExpired: { color: '#5E6761', backgroundColor: '#E9ECE8' },
  statusPreview: { color: C.muted, backgroundColor: C.sage },
  emergencyText: { color: C.emergency },
  date: { color: C.muted, fontSize: 11, marginTop: 5 },
  title: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '700', marginTop: 8 },
  summary: { color: C.muted, fontSize: 13, lineHeight: 19, marginTop: 5 },
  detailsLink: { color: C.primary, fontSize: 12, fontWeight: '700', marginTop: 12 },
  emptyState: { alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 20, paddingVertical: 28, marginTop: 8 },
  emptyTitle: { color: C.text, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  emptyText: { color: C.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 5 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(20, 35, 27, 0.45)', justifyContent: 'flex-end' },
  detailSheet: { width: '100%', height: '84%', maxHeight: '92%', flexShrink: 1, backgroundColor: C.white, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingHorizontal: 20, paddingTop: 8, paddingBottom: Platform.OS === 'android' ? 24 : 8, overflow: 'hidden' },
  sheetTop: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  sheetHandle: { width: 38, height: 4, backgroundColor: C.border },
  closeButton: { ...BUTTON_CONTAINER, position: 'absolute', right: 0, top: 0, width: 42, height: 42 },
  closeText: { color: C.muted, fontSize: 25 },
  detailScroll: { flex: 1, minHeight: 0 },
  detailContent: { paddingTop: 9, paddingBottom: 30 },
  emergencyDetailBanner: { backgroundColor: C.emergency, padding: 9, marginBottom: 14 },
  detailStatusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  detailTitle: { color: C.text, fontSize: 21, lineHeight: 27, fontWeight: '700', marginTop: 7 },
  detailBody: { color: C.text, fontSize: 14, lineHeight: 22, marginTop: 18 },
  instructionsBlock: { marginTop: 18 },
  attachmentsBlock: { marginTop: 18 },
  detailSectionTitle: { color: C.text, fontSize: 14, fontWeight: '700' },
  detailSectionText: { color: C.muted, fontSize: 13, lineHeight: 19, marginTop: 5 },
  detailSampleNotice: { backgroundColor: C.sage, padding: 12, marginTop: 20 },
  detailSampleText: { color: C.primary, fontSize: 12, lineHeight: 18, fontWeight: '600' },
});
