import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import LoginScreen from './src/screens/LoginScreen';
import HomeScreen from './src/screens/HomeScreen';
import RequestDocumentsScreen from './src/screens/RequestDocumentsScreen';
import IncidentReportScreen from './src/screens/IncidentReportScreen';
import CommunityCalendarScreen from './src/screens/CommunityCalendarScreen';
import EmergencyContactsScreen from './src/screens/EmergencyContactsScreen';
import DocumentRequestTrackingScreen from './src/screens/DocumentRequestTrackingScreen';
import AnnouncementsScreen from './src/screens/AnnouncementsScreen';
import AdminDashboardScreen from './src/screens/AdminDashboardScreen';
import AdminDocumentRequestsScreen from './src/screens/AdminDocumentRequestsScreen';
import AdminAnnouncementsScreen from './src/screens/AdminAnnouncementsScreen';
import AdminIncidentReportsScreen from './src/screens/AdminIncidentReportsScreen';
import AdminCommunityCalendarScreen from './src/screens/AdminCommunityCalendarScreen';
import AdminNavigationShell from './src/screens/AdminNavigationShell';
import ProfileScreen from './src/screens/ProfileScreen';
import { INITIAL_COMMUNITY_EVENTS, RESIDENT_NOTIFICATION_DEFAULTS } from './src/data/communityEvents';
import { requestEventReminderPermission, sendLocalEventChangeNotification, syncScheduledEventReminders } from './src/services/eventReminders';
import { enterDemoMode } from './src/services/demoAuthentication';

const COMMUNITY_DATA_KEY = 'e-barangay-community-events-v1';
let communityDataWriteQueue = Promise.resolve();

export default function App() {
  const [screen, setScreen] = useState('login');
  const [authenticatedUser, setAuthenticatedUser] = useState(null);
  const [communityEvents, setCommunityEvents] = useState(INITIAL_COMMUNITY_EVENTS);
  const [residentNotificationPreferences, setResidentNotificationPreferences] = useState(RESIDENT_NOTIFICATION_DEFAULTS);
  const [communityDataReady, setCommunityDataReady] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(COMMUNITY_DATA_KEY).then((saved) => {
      if (!active || !saved) return;
      const data = JSON.parse(saved);
      if (Array.isArray(data.communityEvents)) setCommunityEvents(data.communityEvents);
      if (data.residentNotificationPreferences && typeof data.residentNotificationPreferences.eventRemindersEnabled === 'boolean') {
        setResidentNotificationPreferences(data.residentNotificationPreferences);
      }
    }).catch(() => {}).finally(() => {
      if (active) setCommunityDataReady(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!communityDataReady) return;
    const serialized = JSON.stringify({ communityEvents, residentNotificationPreferences });
    communityDataWriteQueue = communityDataWriteQueue.catch(() => {}).then(() => AsyncStorage.setItem(COMMUNITY_DATA_KEY, serialized)).catch(() => {});
  }, [communityDataReady, communityEvents, residentNotificationPreferences]);

  useEffect(() => {
    if (!communityDataReady) return;
    syncScheduledEventReminders(communityEvents, residentNotificationPreferences.eventRemindersEnabled).catch(() => {});
  }, [communityDataReady, communityEvents, residentNotificationPreferences.eventRemindersEnabled]);

  const changeEventReminderPreference = async (enabled) => {
    if (enabled) {
      try {
        const granted = await requestEventReminderPermission();
        if (!granted) {
          Alert.alert('Notifications are off', 'Allow notifications in your device settings to receive event reminders.');
          return;
        }
      } catch {
        Alert.alert('Unable to enable reminders', 'Check your notification permissions in device settings.');
        return;
      }
    }
    setResidentNotificationPreferences((current) => ({ ...current, eventRemindersEnabled: enabled }));
  };

  const handleLogin = (email, password, role) => {
    const demoUser = enterDemoMode(email, password, role);
    setAuthenticatedUser(demoUser);
    setScreen(demoUser.role === 'admin' ? 'adminDashboard' : 'home');
  };

  const handleLogout = () => {
    setAuthenticatedUser(null);
    setScreen('login');
  };

  if (!authenticatedUser) return <LoginScreen onLogin={handleLogin} />;

  if (authenticatedUser.role === 'resident') {
    if (screen === 'documents') {
      return <RequestDocumentsScreen onBack={() => setScreen('home')} onNavigate={(tab) => {
        if (tab === 'Home') setScreen('home');
        else if (tab === 'Documents') setScreen('documents');
        else if (tab === 'My Requests') setScreen('tracking');
        else if (tab === 'News') alert(`${tab} will be available soon.`);
      }} />;
    }
    if (screen === 'incident') return <IncidentReportScreen onBack={() => setScreen('home')} />;
    if (screen === 'calendar') return <CommunityCalendarScreen onBack={() => setScreen('home')} eventData={communityEvents} residentRemindersEnabled={residentNotificationPreferences.eventRemindersEnabled} />;
    if (screen === 'emergencyContacts') return <EmergencyContactsScreen onBack={() => setScreen('home')} />;
    if (screen === 'tracking') {
      return <DocumentRequestTrackingScreen
        onBack={() => setScreen('home')}
        onNavigate={(tab) => {
          if (tab === 'Home') setScreen('home');
          else if (tab === 'Documents') setScreen('documents');
          else if (tab === 'My Requests') setScreen('tracking');
          else if (tab === 'Profile') setScreen('profile');
        }}
      />;
    }
    if (screen === 'profile') {
      return <ProfileScreen
        onLogout={handleLogout}
        eventRemindersEnabled={residentNotificationPreferences.eventRemindersEnabled}
        onEventRemindersChange={changeEventReminderPreference}
        onNavigate={(tab) => {
          if (tab === 'Home') setScreen('home');
          else if (tab === 'Documents') setScreen('documents');
          else if (tab === 'My Requests') setScreen('tracking');
        }}
      />;
    }
    if (screen === 'announcements') return <AnnouncementsScreen onBack={() => setScreen('home')} />;
    return <HomeScreen
      onRequestDocuments={() => setScreen('documents')}
      onReportIncident={() => setScreen('incident')}
      onCommunityCalendar={() => setScreen('calendar')}
      onEmergencyContacts={() => setScreen('emergencyContacts')}
      onMyRequests={() => setScreen('tracking')}
      onProfile={() => setScreen('profile')}
      onAnnouncements={() => setScreen('announcements')}
    />;
  }

  if (authenticatedUser.role === 'admin') {
    const adminTab = screen === 'adminRequests' ? 'Requests'
      : screen === 'adminIncidents' ? 'Reports'
        : screen === 'adminAnnouncements' ? 'Announcements'
          : screen === 'adminCalendar' ? 'Calendar'
            : screen === 'adminProfile' ? 'Profile' : 'Home';
    return (
      <AdminNavigationShell activeTab={adminTab} onNavigate={(tab) => {
        const routes = { Home: 'adminDashboard', Requests: 'adminRequests', Reports: 'adminIncidents', Announcements: 'adminAnnouncements', Calendar: 'adminCalendar', Profile: 'adminProfile' };
        setScreen(routes[tab] || 'adminDashboard');
      }}>
        {adminTab === 'Home' ? <AdminDashboardScreen /> : null}
        {adminTab === 'Requests' ? <AdminDocumentRequestsScreen embedded onBack={() => setScreen('adminDashboard')} /> : null}
        {adminTab === 'Reports' ? <AdminIncidentReportsScreen embedded onBack={() => setScreen('adminDashboard')} /> : null}
        {adminTab === 'Announcements' ? <AdminAnnouncementsScreen embedded onBack={() => setScreen('adminDashboard')} /> : null}
        {adminTab === 'Calendar' ? <AdminCommunityCalendarScreen embedded onBack={() => setScreen('adminDashboard')} eventData={communityEvents} onEventsChange={setCommunityEvents} onEventChangeNotice={(event, change) => {
          if (residentNotificationPreferences.eventRemindersEnabled) sendLocalEventChangeNotification(event, change).catch(() => {});
        }} /> : null}
        {adminTab === 'Profile' ? <ProfileScreen accountType="administrator" accountData={authenticatedUser} showBottomNavigation={false} onLogout={handleLogout} onNavigate={(tab) => {
          const routes = { Home: 'adminDashboard', Requests: 'adminRequests', Reports: 'adminIncidents', Announcements: 'adminAnnouncements', Calendar: 'adminCalendar', Profile: 'adminProfile' };
          setScreen(routes[tab] || 'adminProfile');
        }} /> : null}
      </AdminNavigationShell>
    );
  }
  return <LoginScreen onLogin={handleLogin} />;
}
