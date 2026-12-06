import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { BUTTON_CONTAINER } from '../styles/buttonLayout';
import { listAnnouncements } from '../services/authApi';
import { BottomNavigation } from './HomeScreen';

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

function statusStyle(status) {
  if (status === 'Published') return styles.statusActive;
  if (status === 'Archived') return styles.statusExpired;
  return styles.statusPreview;
}

function StatusBadge({ status }) {
  return status ? <Text style={[styles.statusBadge, statusStyle(status)]}>{status}</Text> : null;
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
          <Text style={styles.emergencyBannerText}>EMERGENCY ALERT</Text>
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

export default function AnnouncementsScreen({ onBack, announcementData, announcementDataLoading, announcementDataError = '', onRetryAnnouncements, onNavigate, requestNotificationCount = 0 }) {
  const [activeCategory, setActiveCategory] = useState('All');
  const [selectedAnnouncement, setSelectedAnnouncement] = useState(null);
  const [fetchedAnnouncements, setFetchedAnnouncements] = useState(null);
  const [loading, setLoading] = useState(!Array.isArray(announcementData));
  const [loadError, setLoadError] = useState('');
  const swipeStart = useRef(null);
  const swipeDistance = useRef({ x: 0, y: 0 });
  const refreshAnnouncements = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const result = await listAnnouncements();
      const next = Array.isArray(result.announcements) ? result.announcements : [];
      setFetchedAnnouncements(next);
    } catch (error) {
      setLoadError(error.message || 'Unable to load announcements.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    if (Array.isArray(announcementData)) return undefined;
    let active = true;
    listAnnouncements().then((result) => {
      if (active) setFetchedAnnouncements(Array.isArray(result.announcements) ? result.announcements : []);
    }).catch((error) => {
      if (active) setLoadError(error.message || 'Unable to load announcements.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [announcementData]);
  const allAnnouncements = useMemo(() => fetchedAnnouncements || (Array.isArray(announcementData) ? announcementData : []), [announcementData, fetchedAnnouncements]);
  const displayLoading = typeof announcementDataLoading === 'boolean' ? announcementDataLoading : loading;
  const displayError = announcementDataError || loadError;
  const handleRefresh = onRetryAnnouncements || refreshAnnouncements;
  const announcements = useMemo(
    () => activeCategory === 'All'
      ? allAnnouncements
      : allAnnouncements.filter((item) => item.category === activeCategory),
    [activeCategory, allAnnouncements],
  );
  const closeDetails = () => setSelectedAnnouncement(null);
  const touchPoint = (event) => {
    const touch = event.nativeEvent?.touches?.[0] || event.nativeEvent?.changedTouches?.[0] || event.nativeEvent;
    return { x: touch?.pageX || 0, y: touch?.pageY || 0 };
  };
  const startSheetSwipe = (event) => {
    swipeStart.current = touchPoint(event);
    swipeDistance.current = { x: 0, y: 0 };
  };
  const moveSheetSwipe = (event) => {
    if (!swipeStart.current) return;
    const point = touchPoint(event);
    swipeDistance.current = { x: point.x - swipeStart.current.x, y: point.y - swipeStart.current.y };
  };
  const finishSheetSwipe = () => {
    const { x, y } = swipeDistance.current;
    if (y > 80 && y > Math.abs(x) * 1.2) closeDetails();
    swipeStart.current = null;
    swipeDistance.current = { x: 0, y: 0 };
  };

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
        <Pressable accessibilityRole="button" accessibilityLabel="Refresh announcements" disabled={displayLoading} onPress={handleRefresh} style={styles.refreshButton}><Text style={styles.refreshText}>{displayLoading ? 'Loading' : 'Refresh'}</Text></Pressable>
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
        {displayError && announcements.length ? <View style={styles.emptyState}><Text style={styles.emptyTitle}>Announcements may be out of date</Text><Text style={styles.emptyText}>{displayError}</Text><Pressable accessibilityRole="button" onPress={handleRefresh} style={styles.retryButton}><Text style={styles.retryText}>Retry</Text></Pressable></View> : null}
        {displayLoading && !announcements.length ? <View style={styles.emptyState}><Text style={styles.emptyTitle}>Loading announcements</Text></View> : displayError && !announcements.length ? <View style={styles.emptyState}><Text style={styles.emptyTitle}>Unable to load announcements</Text><Text style={styles.emptyText}>{displayError}</Text><Pressable accessibilityRole="button" onPress={handleRefresh} style={styles.retryButton}><Text style={styles.retryText}>Retry</Text></Pressable></View> : announcements.length ? announcements.map((item) => (
          <AnnouncementCard key={item.id} item={item} onPress={setSelectedAnnouncement} />
        )) : displayLoading ? null : displayError ? <View style={styles.emptyState}><Text style={styles.emptyTitle}>Unable to load announcements</Text><Text style={styles.emptyText}>{displayError}</Text><Pressable accessibilityRole="button" onPress={handleRefresh} style={styles.retryButton}><Text style={styles.retryText}>Retry</Text></Pressable></View> : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No announcements available</Text>
            <Text style={styles.emptyText}>There are currently no announcements under this category.</Text>
          </View>
        )}
      </ScrollView>

      <Modal visible={Boolean(selectedAnnouncement)} transparent animationType="slide" statusBarTranslucent onRequestClose={closeDetails}>
        <View style={styles.modalBackdrop}>
          <View style={styles.detailSheet}>
            <View
              style={styles.sheetTop}
              onTouchStart={startSheetSwipe}
              onTouchMove={moveSheetSwipe}
              onTouchEnd={finishSheetSwipe}
              onTouchCancel={() => { swipeStart.current = null; swipeDistance.current = { x: 0, y: 0 }; }}
            >
              <View style={styles.sheetHandle} />
              <Pressable accessibilityRole="button" accessibilityLabel="Close announcement details" onPress={closeDetails} style={styles.closeButton}>
                <Text style={styles.closeText}>{'\u00D7'}</Text>
              </Pressable>
            </View>
            {selectedAnnouncement ? (
              <ScrollView style={styles.detailScroll} contentContainerStyle={styles.detailContent} showsVerticalScrollIndicator>
                {selectedAnnouncement.category === 'Emergency Alerts' ? (
                  <View style={styles.emergencyDetailBanner}><Text style={styles.emergencyBannerText}>EMERGENCY ALERT</Text></View>
                ) : null}
                <View style={styles.detailStatusRow}><Text style={[styles.categoryLabel, selectedAnnouncement.category === 'Emergency Alerts' && styles.emergencyText]}>{selectedAnnouncement.category}</Text><StatusBadge status={selectedAnnouncement.status} /></View>
                <Text style={styles.detailTitle}>{selectedAnnouncement.title}</Text>
                <Text style={styles.date}>{selectedAnnouncement.date}</Text>
                {selectedAnnouncement.imageUri ? <Image accessibilityLabel="Announcement image" source={{ uri: selectedAnnouncement.imageUri }} style={styles.detailImage} resizeMode="cover" /> : null}
                <Text style={styles.detailBody}>{selectedAnnouncement.details}</Text>
                {selectedAnnouncement.instructions ? <View style={styles.instructionsBlock}><Text style={styles.detailSectionTitle}>Instructions</Text><Text style={styles.detailSectionText}>{selectedAnnouncement.instructions}</Text></View> : null}
                {selectedAnnouncement.attachments?.length ? <View style={styles.attachmentsBlock}><Text style={styles.detailSectionTitle}>Attachments</Text>{selectedAnnouncement.attachments.map((attachment, index) => { const label = typeof attachment === 'string' ? attachment : attachment.name || attachment.label || attachment.title || 'Attachment'; return <Text key={`${label}-${index}`} style={styles.detailSectionText}>{label}</Text>; })}</View> : null}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
      {onNavigate ? <BottomNavigation active="News" onChange={onNavigate} notificationCount={requestNotificationCount} /> : null}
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
  refreshButton: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, backgroundColor: C.sage },
  refreshText: { color: C.primary, fontSize: 12, fontWeight: '700' },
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
  statusExpired: { color: C.muted, backgroundColor: '#E9ECE8' },
  statusPreview: { color: C.muted, backgroundColor: C.sage },
  emergencyText: { color: C.emergency },
  date: { color: C.muted, fontSize: 11, marginTop: 5 },
  title: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '700', marginTop: 8 },
  summary: { color: C.muted, fontSize: 13, lineHeight: 19, marginTop: 5 },
  detailsLink: { color: C.primary, fontSize: 12, fontWeight: '700', marginTop: 12 },
  emptyState: { alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, paddingHorizontal: 20, paddingVertical: 28, marginTop: 8 },
  emptyTitle: { color: C.text, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  emptyText: { color: C.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 5 },
  retryButton: { paddingHorizontal: 18, paddingVertical: 10, backgroundColor: C.primary, marginTop: 14 },
  retryText: { color: C.white, fontSize: 12, fontWeight: '700' },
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
  detailImage: { width: '100%', height: 190, backgroundColor: C.sage, marginTop: 14 },
  detailBody: { color: C.text, fontSize: 14, lineHeight: 22, marginTop: 18 },
  instructionsBlock: { marginTop: 18 },
  attachmentsBlock: { marginTop: 18 },
  detailSectionTitle: { color: C.text, fontSize: 14, fontWeight: '700' },
  detailSectionText: { color: C.muted, fontSize: 13, lineHeight: 19, marginTop: 5 },
});
