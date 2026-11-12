import { useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';

const C = {
  bg: '#F7F5EC', white: '#FFFFFF', blue: '#244C3B', navy: '#303A35',
  muted: '#5F6A63', teal: '#244C3B', mint: '#DCE8DE', active: '#DCE8DE',
  border: '#D8DED5', gold: '#B69A5A',
};

const SERVICES = [
  { icon: '▤', title: 'Request Documents', detail: 'Clearance & certificates' },
  { icon: '⚑', title: 'Report Incident', detail: 'Let your barangay know' },
  { icon: '◉', title: 'Announcements', detail: 'Notices & local updates' },
  { icon: '▦', title: 'Community Calendar', detail: 'Events & activities' },
  { icon: '☎', title: 'Emergency Contacts', detail: 'Police, fire & medical' },
  { icon: '⚒', title: 'Barangay Services', detail: 'Find the help you need' },
];

const NEWS = [
  { date: 'SAMPLE · 16 Nov 2026', category: 'HEALTH ADVISORY', title: 'Sample community health notice', detail: 'Example notice · Indang, Cavite', shade: '#DCE8DE', symbol: '✚' },
  { date: 'SAMPLE · 15 Nov 2026', category: 'CLEAN-UP DRIVES', title: 'Sample neighborhood clean-up', detail: 'Example notice · Indang, Cavite', shade: '#E8E4D5', symbol: '⌂' },
];

const showPlaceholder = (name) => Alert.alert(name, `${name} is not connected in this preview. Contact your barangay office for current information.`);

function Header({ onNotification }) {
  return (
    <View style={s.header}>
      <View style={s.headerLeft}>
        <View style={s.brandIcon}><Text style={s.building}>⌂</Text></View>
        <View>
          <Text style={s.brandName}>e-Barangay</Text>
          <Text style={s.brandLocation}>Indang, Cavite</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Notifications" onPress={onNotification} style={s.bellHit}>
        <Text style={s.bell}>•</Text><View style={s.dot} />
      </Pressable>
    </View>
  );
}

function ServiceCard({ item, onPress }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress || (() => showPlaceholder(item.title))} style={s.serviceCard}>
      <View style={s.serviceIconBox}><Text style={s.serviceIcon}>{item.icon}</Text></View>
      <Text style={s.serviceTitle}>{item.title}</Text>
      <Text style={s.serviceDetail}>{item.detail}</Text>
    </Pressable>
  );
}

function NewsCard({ item }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => showPlaceholder(item.title)} style={s.newsCard}>
      <View style={[s.newsPhoto, { backgroundColor: item.shade }]}>
        <Text style={s.newsPhotoMark}>{item.symbol}</Text>
        <View style={s.dateBadge}><Text style={s.dateText}>{item.date}</Text></View>
      </View>
      <View style={s.newsCopy}>
        <Text style={s.category}>{item.category}</Text>
        <Text style={s.newsTitle} numberOfLines={2}>{item.title}</Text>
        <Text style={s.newsDetail} numberOfLines={1}>{item.detail}</Text>
      </View>
    </Pressable>
  );
}

function BottomNavigation({ active, onChange }) {
  const tabs = [
    { label: 'Home', icon: '⌂' }, { label: 'Services', icon: '▦' },
    { label: 'My Requests', icon: '▤' }, { label: 'Profile', icon: '○' },
  ];
  return (
    <View style={s.bottomBar}>
      {tabs.map((tab) => {
        const selected = active === tab.label;
        return (
          <Pressable key={tab.label} accessibilityRole="button" onPress={() => onChange(tab.label)} style={[s.tab, selected && s.tabActive]}>
            <Text style={[s.tabIcon, selected && s.tabSelected]}>{tab.icon}</Text>
            <Text style={[s.tabLabel, selected && s.tabSelected]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function HomeScreen({ onLogout, onRequestDocuments, onReportIncident, onCommunityCalendar, onEmergencyContacts, onMyRequests, onAnnouncements }) {
  const [activeTab, setActiveTab] = useState('Home');
  const tabChanged = (tab) => {
    setActiveTab(tab);
    if (tab === 'Services') onRequestDocuments?.();
    else if (tab === 'My Requests') onMyRequests?.();
    else if (tab !== 'Home') showPlaceholder(tab);
  };

  return (
    <View style={s.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.white} />
      <ScrollView style={s.scroll} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <View style={s.topArea}>
          <Header onNotification={() => showPlaceholder('Notifications')} />
          <Pressable onLongPress={onLogout} style={s.welcome} accessibilityHint="Long press to return to login preview">
            <View style={s.avatar}><Text style={s.initials}>JD</Text></View>
            <View>
              <Text style={s.greeting}>Hello, Juan!</Text>
              <Text style={s.greetingDetail}>Your community, connected.</Text>
            </View>
          </Pressable>
        </View>

        <View style={s.mainArea}>
          <View style={s.localBanner}>
            <View style={s.bannerAccent} />
            <View style={s.bannerCopy}>
              <Text style={s.bannerEyebrow}>OUR COMMUNITY</Text>
              <Text style={s.bannerTitle}>Serbisyong barangay, mas malapit sa iyo.</Text>
              <Text style={s.bannerDetail}>Community services for residents of Indang, Cavite.</Text>
            </View>
            <View style={s.bannerMark}><Text style={s.bannerMarkText}>I</Text></View>
          </View>
          <Text style={s.sectionTitle}>How can we help?</Text>
          <View style={s.grid}>
            {SERVICES.map((item) => <ServiceCard key={item.title} item={item} onPress={item.title === 'Request Documents' ? onRequestDocuments : item.title === 'Report Incident' ? onReportIncident : item.title === 'Community Calendar' ? onCommunityCalendar : item.title === 'Emergency Contacts' ? onEmergencyContacts : item.title === 'Announcements' ? onAnnouncements : undefined} />)}
          </View>
          <View style={s.newsHeader}>
            <View><Text style={s.sectionTitle}>Latest Community News</Text><Text style={s.newsIntro}>Updates and activities in Indang</Text></View>
            <Pressable accessibilityRole="button" onPress={onAnnouncements}><Text style={s.seeAll}>See all</Text></Pressable>
          </View>
        </View>
        <FlatList
          horizontal
          data={NEWS}
          keyExtractor={(item) => item.title}
          renderItem={({ item }) => <NewsCard item={item} />}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.newsList}
        />
      </ScrollView>
      <BottomNavigation active={activeTab} onChange={tabChanged} />
      <Pressable onPress={onLogout} style={s.devReturn} accessibilityRole="button">
        <Text style={s.devReturnText}>‹ Login preview</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  scroll: { flex: 1 },
  content: { paddingBottom: 14 },
  topArea: { backgroundColor: C.white, paddingHorizontal: 22, paddingTop: 8, paddingBottom: 20 },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  brandIcon: { width: 44, height: 44, borderRadius: 8, backgroundColor: C.active, alignItems: 'center', justifyContent: 'center' },
  building: { color: C.blue, fontSize: 25, transform: [{ rotate: '180deg' }] },
  brandName: { color: C.blue, fontSize: 24, fontWeight: '700', lineHeight: 28 },
  brandLocation: { color: C.muted, fontSize: 13, marginTop: 2 },
  bellHit: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  bell: { color: C.blue, fontSize: 24, fontWeight: '600' },
  dot: { position: 'absolute', width: 7, height: 7, backgroundColor: C.gold, borderRadius: 4, top: 7, right: 8, borderWidth: 1, borderColor: C.white },
  welcome: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.mint, borderWidth: 1, borderColor: '#C7EAE3', alignItems: 'center', justifyContent: 'center' },
  initials: { color: C.teal, fontSize: 16, fontWeight: '600' },
  greeting: { color: C.navy, fontSize: 27, lineHeight: 32, fontWeight: '700' },
  greetingDetail: { color: C.muted, fontSize: 15, marginTop: 2 },
  mainArea: { paddingHorizontal: 22, paddingTop: 22 },
  localBanner: { minHeight: 128, flexDirection: 'row', backgroundColor: '#244C3B', marginBottom: 23, overflow: 'hidden' },
  bannerAccent: { width: 4, backgroundColor: C.gold },
  bannerCopy: { flex: 1, paddingHorizontal: 16, paddingVertical: 17, justifyContent: 'center' },
  bannerEyebrow: { color: '#DCE8DE', fontSize: 10, lineHeight: 14, fontWeight: '700', letterSpacing: 1.1 },
  bannerTitle: { color: C.white, fontSize: 18, lineHeight: 23, fontWeight: '700', marginTop: 5 },
  bannerDetail: { color: '#E1E8E2', fontSize: 12, lineHeight: 17, marginTop: 5 },
  bannerMark: { width: 54, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.18)', marginVertical: 17 },
  bannerMarkText: { color: '#DCE8DE', fontSize: 30, fontWeight: '700' },
  sectionTitle: { color: C.navy, fontSize: 19, lineHeight: 24, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12, marginTop: 13 },
  serviceCard: { width: '48.3%', minHeight: 145, backgroundColor: C.white, borderRadius: 8, borderWidth: 1, borderColor: C.border, padding: 16 },
  serviceIconBox: { width: 40, height: 40, borderRadius: 7, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center', marginBottom: 9 },
  serviceIcon: { color: C.teal, fontSize: 24, fontWeight: '600' },
  serviceTitle: { color: C.navy, fontSize: 16, lineHeight: 19, fontWeight: '700' },
  serviceDetail: { color: C.muted, fontSize: 13, marginTop: 4, lineHeight: 17 },
  newsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 30, marginBottom: 15 },
  newsIntro: { color: C.muted, fontSize: 13, marginTop: 4 },
  seeAll: { color: C.blue, fontSize: 14, fontWeight: '600' },
  newsList: { paddingHorizontal: 22, gap: 12, paddingBottom: 16 },
  newsCard: { width: 302, backgroundColor: C.white, borderRadius: 8, borderWidth: 1, borderColor: C.border, overflow: 'hidden' },
  newsPhoto: { height: 110, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: C.border },
  newsPhotoMark: { fontSize: 34, color: C.blue, opacity: 0.75 },
  dateBadge: { position: 'absolute', left: 12, bottom: 10, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 5, backgroundColor: C.white },
  dateText: { color: C.navy, fontSize: 11, fontWeight: '700' },
  newsCopy: { paddingHorizontal: 16, paddingTop: 13, paddingBottom: 15 },
  category: { color: C.teal, fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  newsTitle: { color: C.navy, fontSize: 18, lineHeight: 22, fontWeight: '700', marginTop: 6 },
  newsDetail: { color: C.muted, fontSize: 12, marginTop: 9 },
  bottomBar: { minHeight: 82, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 8, flexDirection: 'row', alignItems: 'stretch', justifyContent: 'space-between', backgroundColor: C.white, borderTopWidth: 1, borderColor: C.border },
  tab: { flex: 1, borderRadius: 6, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabActive: { backgroundColor: C.active },
  tabIcon: { color: '#64748B', fontSize: 23, lineHeight: 27 },
  tabLabel: { color: '#64748B', fontSize: 12, fontWeight: '500' },
  tabSelected: { color: C.blue, fontWeight: '700' },
  devReturn: { position: 'absolute', right: 10, bottom: 90, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 6, opacity: 0.88 },
  devReturnText: { color: C.blue, fontSize: 11, fontWeight: '600' },
});
