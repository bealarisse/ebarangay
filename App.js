import { useState } from 'react';
import LoginScreen from './src/screens/LoginScreen';
import HomeScreen from './src/screens/HomeScreen';
import RequestDocumentsScreen from './src/screens/RequestDocumentsScreen';
import IncidentReportScreen from './src/screens/IncidentReportScreen';
import CommunityCalendarScreen from './src/screens/CommunityCalendarScreen';
import EmergencyContactsScreen from './src/screens/EmergencyContactsScreen';
import DocumentRequestTrackingScreen from './src/screens/DocumentRequestTrackingScreen';
import AnnouncementsScreen from './src/screens/AnnouncementsScreen';
import AdminLoginScreen from './src/screens/AdminLoginScreen';
import AdminDashboardScreen from './src/screens/AdminDashboardScreen';
import AdminDocumentRequestsScreen from './src/screens/AdminDocumentRequestsScreen';
import AdminAnnouncementsScreen from './src/screens/AdminAnnouncementsScreen';
import AdminIncidentReportsScreen from './src/screens/AdminIncidentReportsScreen';
import AdminCommunityCalendarScreen from './src/screens/AdminCommunityCalendarScreen';
import AdminNavigationShell from './src/screens/AdminNavigationShell';

export default function App() {
  const [screen, setScreen] = useState('login');
  if (screen === 'documents') {
    return <RequestDocumentsScreen onBack={() => setScreen('home')} onNavigate={(tab) => {
      if (tab === 'Home') setScreen('home');
      else if (tab === 'Requests') setScreen('tracking');
      else if (tab !== 'Services') alert(`${tab} will be available soon.`);
    }} />;
  }
  if (screen === 'incident') {
    return <IncidentReportScreen onBack={() => setScreen('home')} />;
  }
  if (screen === 'calendar') {
    return <CommunityCalendarScreen onBack={() => setScreen('home')} />;
  }
  if (screen === 'emergencyContacts') {
    return <EmergencyContactsScreen onBack={() => setScreen('home')} />;
  }
  if (screen === 'tracking') {
    return <DocumentRequestTrackingScreen onBack={() => setScreen('home')} />;
  }
  if (screen === 'announcements') {
    return <AnnouncementsScreen onBack={() => setScreen('home')} />;
  }
  if (screen === 'adminLogin') {
    return <AdminLoginScreen onBack={() => setScreen('login')} onPreviewDashboard={() => setScreen('adminDashboard')} />;
  }
  if (screen.startsWith('admin')) {
    const adminTab = screen === 'adminRequests' ? 'Requests'
      : screen === 'adminIncidents' ? 'Reports'
        : screen === 'adminAnnouncements' ? 'Announcements'
          : screen === 'adminCalendar' ? 'Calendar' : 'Home';
    return (
      <AdminNavigationShell activeTab={adminTab} onNavigate={(tab) => {
        const routes = { Home: 'adminDashboard', Requests: 'adminRequests', Reports: 'adminIncidents', Announcements: 'adminAnnouncements', Calendar: 'adminCalendar' };
        setScreen(routes[tab] || 'adminDashboard');
      }}>
        {adminTab === 'Home' ? <AdminDashboardScreen onLogout={() => setScreen('adminLogin')} /> : null}
        {adminTab === 'Requests' ? <AdminDocumentRequestsScreen embedded onBack={() => setScreen('adminDashboard')} /> : null}
        {adminTab === 'Reports' ? <AdminIncidentReportsScreen embedded onBack={() => setScreen('adminDashboard')} /> : null}
        {adminTab === 'Announcements' ? <AdminAnnouncementsScreen embedded onBack={() => setScreen('adminDashboard')} /> : null}
        {adminTab === 'Calendar' ? <AdminCommunityCalendarScreen embedded onBack={() => setScreen('adminDashboard')} /> : null}
      </AdminNavigationShell>
    );
  }
  return screen === 'home'
    ? <HomeScreen
      onLogout={() => setScreen('login')}
      onRequestDocuments={() => setScreen('documents')}
      onReportIncident={() => setScreen('incident')}
      onCommunityCalendar={() => setScreen('calendar')}
      onEmergencyContacts={() => setScreen('emergencyContacts')}
      onMyRequests={() => setScreen('tracking')}
      onAnnouncements={() => setScreen('announcements')}
    />
    : <LoginScreen onLogin={() => setScreen('home')} onAdminPortal={() => setScreen('adminLogin')} />;
}
