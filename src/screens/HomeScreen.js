import { useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { showAlert } from '../utils/dialogs';
const C = {
  bg: '#F7F5EC', white: '#FFFFFF', blue: '#244C3B', navy: '#303A35',
  muted: '#5F6A63', teal: '#244C3B', mint: '#DCE8DE', active: '#DCE8DE',
  border: '#D8DED5', gold: '#B69A5A',
};

const HOME_FEATURES = [
  { icon: '▤', title: 'Request Documents', detail: 'Clearance & certificates' },
  { icon: '⚑', title: 'Report Incident', detail: 'Let your barangay know' },
  { icon: '◉', title: 'Announcements', detail: 'Notices & local updates' },
  { icon: '▦', title: 'Community Calendar', detail: 'Events & activities' },
  { icon: '☎', title: 'Emergency Contacts', detail: 'Police, fire & medical' },
  { icon: '◷', title: 'My Incident Reports', detail: 'Track submitted reports' },
];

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

function ServiceCard({ item, onPress, style }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress || (() => {})} style={[s.serviceCard, style]}>
      <View style={s.serviceIconBox}><Text style={s.serviceIcon}>{item.icon}</Text></View>
      <Text style={s.serviceTitle}>{item.title}</Text>
      <Text style={s.serviceDetail}>{item.detail}</Text>
    </Pressable>
  );
}

function NewsCard({ item, onPress }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Open announcement ${item.title}`} onPress={onPress} style={s.newsCard}>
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

export function BottomNavigation({ active, onChange, notificationCount = 0 }) {
  const tabs = [
    { label: 'Home', icon: '⌂' }, { label: 'Documents', icon: '▤' },
    { label: 'My Requests', icon: '▤' }, { label: 'News', icon: '⚑' }, { label: 'Profile', icon: '○' },
  ];
  return (
    <View style={s.bottomBar}>
      {tabs.map((tab) => {
        const selected = active === tab.label;
        return (
          <Pressable key={tab.label} accessibilityRole="button" accessibilityLabel={`Open ${tab.label}`} onPress={() => onChange(tab.label)} style={[s.tab, selected && s.tabActive]}>
            <View style={s.tabIconWrap}>
              <Text style={[s.tabIcon, selected && s.tabSelected]}>{tab.icon}</Text>
              {tab.label === 'My Requests' && notificationCount > 0 ? <View style={s.notificationBadge}><Text style={s.notificationBadgeText}>{notificationCount > 9 ? '9+' : notificationCount}</Text></View> : null}
            </View>
            <Text style={[s.tabLabel, selected && s.tabSelected]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function HomeScreen({ onRequestDocuments, onReportIncident, onIncidentHistory, onCommunityCalendar, onEmergencyContacts, onMyRequests, onAnnouncements, onProfile, announcementData = [], announcementsLoading = false, announcementsLoaded = false, announcementsError = '', onRetryAnnouncements, accountData, requestNotificationCount = 0 }) {
  const [activeTab, setActiveTab] = useState('Home');
  const tabChanged = (tab) => {
    setActiveTab(tab);
    if (tab === 'Documents') onRequestDocuments?.();
    else if (tab === 'My Requests') onMyRequests?.();
    else if (tab === 'News') onAnnouncements?.();
    else if (tab === 'Profile') onProfile?.();
  };
  const initials=(accountData?.fullName||'Resident').trim().split(/\s+/).map((part)=>part[0]).join('').slice(0,2).toUpperCase();
  const news=announcementData.slice(0,5).map((item)=>({id:item.id,date:item.date,category:item.category,title:item.title,detail:item.summary||item.description,shade:item.emergency?'#F5E8E4':'#DCE8DE',symbol:item.emergency?'!':'⌂'}));

  return (
    <View style={s.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.white} />
      <ScrollView style={s.scroll} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <View style={s.topArea}>
          <Header onNotification={() => showAlert('Notifications', 'Notifications are not available yet.')} />
          <View style={s.headerDivider} />
          <View style={s.welcome}>
            <View style={s.avatar}><Text style={s.initials}>{initials}</Text></View>
            <Text style={s.greeting}>{accountData?.fullName ? `Hello, ${accountData.fullName.split(/\s+/)[0]}!` : 'Welcome to e-Barangay'}</Text>
          </View>
        </View>

        <View style={s.mainArea}>
          <Text style={s.sectionTitle}>How can we help?</Text>
          <View style={s.grid}>
            {HOME_FEATURES.map((item, index) => <ServiceCard key={item.title} item={item} style={index === HOME_FEATURES.length - 1 && HOME_FEATURES.length % 2 === 1 ? s.finalFeatureCard : undefined} onPress={item.title === 'Request Documents' ? onRequestDocuments : item.title === 'Report Incident' ? onReportIncident : item.title === 'My Incident Reports' ? onIncidentHistory : item.title === 'Community Calendar' ? onCommunityCalendar : item.title === 'Emergency Contacts' ? onEmergencyContacts : item.title === 'Announcements' ? onAnnouncements : undefined} />)}
          </View>
          <View style={s.newsHeader}>
            <View><Text style={s.sectionTitle}>Latest Community News</Text><Text style={s.newsIntro}>Updates and activities in Indang</Text></View>
            <Pressable accessibilityRole="button" onPress={onAnnouncements}><Text style={s.seeAll}>See all</Text></Pressable>
          </View>
        </View>
        <FlatList
          horizontal
          data={news}
          keyExtractor={(item, index) => String(item.id || `${item.title}-${index}`)}
          renderItem={({ item }) => <NewsCard item={item} onPress={onAnnouncements} />}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.newsList}
        />
        {announcementsError ? (
          <View style={s.newsNotice}>
            <Text style={s.newsError}>Unable to load announcements. {announcementsError}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Retry loading announcements" disabled={announcementsLoading} onPress={onRetryAnnouncements} style={s.newsRetry}>
              <Text style={s.newsRetryText}>{announcementsLoading ? 'Retrying…' : 'Retry'}</Text>
            </Pressable>
          </View>
        ) : announcementsLoading ? <Text style={s.newsEmpty}>Loading announcements…</Text> : null}
        {!announcementsLoading && !announcementsError && announcementsLoaded && !news.length ? <Text style={s.newsEmpty}>No published announcements yet.</Text> : null}
      </ScrollView>
      <BottomNavigation active={activeTab} onChange={tabChanged} notificationCount={requestNotificationCount} />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  scroll: { flex: 1 },
  content: { paddingBottom: 14 },
  topArea: { backgroundColor: C.white, paddingHorizontal: 22, paddingTop: 8, paddingBottom: 20 },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerDivider: { height: 1, backgroundColor: C.border, marginTop: 8 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  brandIcon: { width: 44, height: 44, borderRadius: 8, backgroundColor: C.active, alignItems: 'center', justifyContent: 'center' },
  building: { color: C.blue, fontSize: 25, transform: [{ rotate: '180deg' }] },
  brandName: { color: C.blue, fontSize: 24, fontWeight: '700', lineHeight: 28 },
  brandLocation: { color: C.muted, fontSize: 13, marginTop: 2 },
  bellHit: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  bell: { color: C.blue, fontSize: 24, fontWeight: '600' },
  dot: { position: 'absolute', width: 7, height: 7, backgroundColor: C.gold, borderRadius: 4, top: 7, right: 8, borderWidth: 1, borderColor: C.white },
  welcome: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.mint, borderWidth: 1, borderColor: '#C7EAE3', alignItems: 'center', justifyContent: 'center' },
  initials: { color: C.teal, fontSize: 16, fontWeight: '600' },
  greeting: { color: C.navy, fontSize: 27, lineHeight: 32, fontWeight: '700' },
  mainArea: { paddingHorizontal: 22, paddingTop: 16 },
  sectionTitle: { color: C.navy, fontSize: 19, lineHeight: 24, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12, marginTop: 13 },
  serviceCard: { width: '48.3%', minHeight: 145, backgroundColor: C.white, borderRadius: 8, borderWidth: 1, borderColor: C.border, padding: 16 },
  finalFeatureCard: { alignSelf: 'center' },
  serviceIconBox: { width: 40, height: 40, borderRadius: 7, backgroundColor: C.mint, alignItems: 'center', justifyContent: 'center', marginBottom: 9 },
  serviceIcon: { color: C.teal, fontSize: 24, fontWeight: '600' },
  serviceTitle: { color: C.navy, fontSize: 16, lineHeight: 19, fontWeight: '700' },
  serviceDetail: { color: C.muted, fontSize: 13, marginTop: 4, lineHeight: 17 },
  newsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 30, marginBottom: 15 },
  newsIntro: { color: C.muted, fontSize: 13, marginTop: 4 },
  seeAll: { color: C.blue, fontSize: 14, fontWeight: '600' },
  newsList: { paddingHorizontal: 22, gap: 12, paddingBottom: 16 },
  newsEmpty: { color: C.muted, fontSize: 12, paddingHorizontal: 22, paddingBottom: 16 },
  newsNotice: { marginHorizontal: 22, marginBottom: 14, padding: 12, backgroundColor: '#F5E8E4', borderRadius: 6 },
  newsError: { color: '#8A3B32', fontSize: 12, lineHeight: 17 },
  newsRetry: { alignSelf: 'flex-start', paddingTop: 9 },
  newsRetryText: { color: C.blue, fontSize: 12, fontWeight: '700' },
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
  tab: { flex: 1, minWidth: 0, borderRadius: 6, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 1 },
  tabActive: { backgroundColor: C.active },
  tabIcon: { color: '#64748B', fontSize: 23, lineHeight: 27 },
  tabIconWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  notificationBadge: { position: 'absolute', top: -4, right: -12, minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 8, backgroundColor: '#C62828', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#FFFFFF' },
  notificationBadgeText: { color: '#FFFFFF', fontSize: 9, lineHeight: 11, fontWeight: '700', textAlign: 'center' },
  tabLabel: { color: '#64748B', fontSize: 10, fontWeight: '500', textAlign: 'center' },
  tabSelected: { color: C.blue, fontWeight: '700' },
});