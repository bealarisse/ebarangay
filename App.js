import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import LoginScreen from './src/screens/LoginScreen';
import RegistrationScreen from './src/screens/RegistrationScreen';
import RegistrationStatusScreen from './src/screens/RegistrationStatusScreen';
import AdminResidentVerificationScreen from './src/screens/AdminResidentVerificationScreen';
import HomeScreen from './src/screens/HomeScreen';
import RequestDocumentsScreen from './src/screens/RequestDocumentsScreen';
import IncidentReportScreen from './src/screens/IncidentReportScreen';
import IncidentReportHistoryScreen from './src/screens/IncidentReportHistoryScreen';
import CommunityCalendarScreen from './src/screens/CommunityCalendarScreen';
import EmergencyContactsScreen from './src/screens/EmergencyContactsScreen';
import AdminEmergencyContactsScreen from './src/screens/AdminEmergencyContactsScreen';
import DocumentRequestTrackingScreen from './src/screens/DocumentRequestTrackingScreen';
import AnnouncementsScreen from './src/screens/AnnouncementsScreen';
import AdminDashboardScreen from './src/screens/AdminDashboardScreen';
import AdminActivityScreen from './src/screens/AdminActivityScreen';
import AdminDocumentRequestsScreen from './src/screens/AdminDocumentRequestsScreen';
import AdminAnnouncementsScreen from './src/screens/AdminAnnouncementsScreen';
import AdminIncidentReportsScreen from './src/screens/AdminIncidentReportsScreen';
import AdminCommunityCalendarScreen from './src/screens/AdminCommunityCalendarScreen';
import AdminNavigationShell from './src/screens/AdminNavigationShell';
import ProfileScreen from './src/screens/ProfileScreen';
import { RESIDENT_NOTIFICATION_DEFAULTS } from './src/data/communityEvents';
import { requestEventReminderPermission, sendLocalEventChangeNotification, syncScheduledEventReminders } from './src/services/eventReminders';
import { signIn, registerResident, signOut, updateResidentProfile, recoverPassword, listCommunityEvents, listAnnouncements, getAdminDashboardSummary, listAdminActivity, listResidentApplications, getResidentProfile, getDocumentRequestNotificationCount } from './src/services/authApi';

import { showAlert } from './src/utils/dialogs';
const COMMUNITY_DATA_KEY = 'e-barangay-community-events-v1';
const REGISTRATION_STATUS_KEY = 'e-barangay-registration-status-v1';
let communityDataWriteQueue = Promise.resolve();

export default function App() {
  const [screen, setScreen] = useState('login');
  const [selectedAdminActivityId, setSelectedAdminActivityId] = useState(null);
  const [adminRequestFilter, setAdminRequestFilter] = useState('All');
  const [adminSelectedRequestId, setAdminSelectedRequestId] = useState(null);
  const [adminNotificationsOpen, setAdminNotificationsOpen] = useState(false);
  const [adminSummaryCounts, setAdminSummaryCounts] = useState({});
  const [adminRecentActivities, setAdminRecentActivities] = useState([]);
  const [adminActivityHistory, setAdminActivityHistory] = useState([]);
  const [adminDashboardError, setAdminDashboardError] = useState('');
  const [adminDashboardLoading, setAdminDashboardLoading] = useState(true);
  const [adminDashboardRefreshKey, setAdminDashboardRefreshKey] = useState(0);
  const adminDashboardRequestId = useRef(0);
  const [authenticatedUser, setAuthenticatedUser] = useState(null);
  const [communityEvents, setCommunityEvents] = useState([]);
  const [communityEventsLoad, setCommunityEventsLoad] = useState({ loading: true, loaded: false, error: '' });
  const [communityEventsRefreshKey, setCommunityEventsRefreshKey] = useState(0);
  const [residentNotificationPreferences, setResidentNotificationPreferences] = useState(RESIDENT_NOTIFICATION_DEFAULTS);
  const [communityDataReady, setCommunityDataReady] = useState(false);
  const [authToken, setAuthToken] = useState(null);
  const [requestNotificationCount, setRequestNotificationCount] = useState(0);
  const [residentAnnouncements,setResidentAnnouncements]=useState([]);
  const [residentAnnouncementsLoad, setResidentAnnouncementsLoad] = useState({ loading: true, loaded: false, error: '' });
  const [residentAnnouncementsRefreshKey, setResidentAnnouncementsRefreshKey] = useState(0);
  const [registrationInitialEmail,setRegistrationInitialEmail]=useState('');
  const [registrationResult,setRegistrationResult]=useState(null);
  const [residentProfile, setResidentProfile] = useState(null);
  const handleEventRemindersLoaded = useCallback((enabled) => {
    setResidentNotificationPreferences((current) => ({ ...current, eventRemindersEnabled: enabled }));
  }, []);

  useEffect(() => {
    if (!authenticatedUser || !authToken) { setRequestNotificationCount(0); return undefined; }
    let active = true;
    const refreshCount = async () => {
      try {
        const result = await getDocumentRequestNotificationCount(authToken);
        if (active) setRequestNotificationCount(Number.isFinite(result?.count) ? result.count : 0);
      } catch { /* Keep the last persisted count visible during temporary network failures. */ }
    };
    refreshCount();
    const interval = setInterval(refreshCount, 5000);
    return () => { active = false; clearInterval(interval); };
  }, [authenticatedUser?.id, authenticatedUser?.role, authToken, screen]);

  useEffect(() => {
    if (authenticatedUser?.role !== 'resident' || !authToken || !['home', 'calendar', 'announcements'].includes(screen)) return undefined;
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      setCommunityEventsLoad((current) => ({ ...current, loading: true, error: '' }));
      try {
        const result = await listCommunityEvents();
        if (!Array.isArray(result?.events)) throw new Error('The community calendar returned invalid data.');
        if (active) {
          setCommunityEvents(result.events);
          setCommunityEventsLoad({ loading: false, loaded: true, error: '' });
        }
      } catch (error) {
        if (active) setCommunityEventsLoad((current) => ({ ...current, loading: false, error: error.message || 'Unable to load community events.' }));
      }
    });
    return () => { active = false; };
  }, [authenticatedUser?.role, authToken, screen, communityEventsRefreshKey]);

  useEffect(() => {
    if (authenticatedUser?.role !== 'resident' || !authToken || !['home', 'calendar', 'announcements'].includes(screen)) return undefined;
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      setResidentAnnouncementsLoad((current) => ({ ...current, loading: true, error: '' }));
      try {
        const result = await listAnnouncements();
        if (!Array.isArray(result?.announcements)) throw new Error('The announcements service returned invalid data.');
        if (active) {
          setResidentAnnouncements(result.announcements);
          setResidentAnnouncementsLoad({ loading: false, loaded: true, error: '' });
        }
      } catch (error) {
        if (active) setResidentAnnouncementsLoad((current) => ({ ...current, loading: false, error: error.message || 'Unable to load announcements.' }));
      }
    });
    return () => { active = false; };
  }, [authenticatedUser?.role, authToken, screen, residentAnnouncementsRefreshKey]);

  const retryCommunityEvents = () => {
    setCommunityEventsLoad((current) => ({ ...current, loading: true, error: '' }));
    setCommunityEventsRefreshKey((value) => value + 1);
  };
  const retryResidentAnnouncements = () => {
    setResidentAnnouncementsLoad((current) => ({ ...current, loading: true, error: '' }));
    setResidentAnnouncementsRefreshKey((value) => value + 1);
  };

  useEffect(() => {
    if(authenticatedUser?.role!=='admin'||!authToken||!['adminDashboard','adminActivity'].includes(screen))return undefined;
    let active=true;
    const requestId=++adminDashboardRequestId.current;
    Promise.resolve().then(async()=>{
      if(!active||requestId!==adminDashboardRequestId.current)return;
      setAdminDashboardLoading(true);
      setAdminDashboardError('');
      try{
        const [summary,activity,residentApplications]=await Promise.all([
          getAdminDashboardSummary(authToken),
          listAdminActivity(authToken,screen==='adminDashboard'?5:undefined),
          listResidentApplications(authToken,{status:'pending',page:1,limit:1}),
        ]);
        if(!active||requestId!==adminDashboardRequestId.current)return;
        setAdminSummaryCounts({
          ...(summary.counts||{}),
          pendingResidentAccounts: Number(residentApplications.pendingCount)||0,
        });
        const records=Array.isArray(activity.activities)?activity.activities:[];
        if(screen==='adminDashboard')setAdminRecentActivities(records);else setAdminActivityHistory(records);
      }catch(error){
        if(active&&requestId===adminDashboardRequestId.current)setAdminDashboardError(error.message||'Unable to load dashboard data.');
      }finally{
        if(active&&requestId===adminDashboardRequestId.current)setAdminDashboardLoading(false);
      }
    });
    return()=>{active=false;};
  },[authenticatedUser?.role,authToken,screen,adminDashboardRefreshKey]);

  useEffect(() => {
    if (authenticatedUser?.role !== 'resident' || !authToken) return undefined;
    let active = true;
    getResidentProfile(authToken).then(({ profile }) => {
      if (active) setResidentProfile((current) => ({ ...(current || { role: 'resident' }), ...profile, contactNumber: profile.contactNumber }));
    }).catch(() => {});
    return () => { active = false; };
  }, [authenticatedUser, authToken]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(COMMUNITY_DATA_KEY).then((saved) => {
      if (!active || !saved) return;
      const data = JSON.parse(saved);
      if (data.residentNotificationPreferences && typeof data.residentNotificationPreferences.eventRemindersEnabled === 'boolean') {
        setResidentNotificationPreferences(data.residentNotificationPreferences);
      }
    }).catch(() => {}).finally(() => {
      if (active) setCommunityDataReady(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(REGISTRATION_STATUS_KEY).then((stored) => {
      if (!active || !stored) return;
      const application = JSON.parse(stored);
      if (application?.applicationId && application?.statusToken) setRegistrationResult(application);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!communityDataReady) return;
    const serialized = JSON.stringify({ residentNotificationPreferences });
    communityDataWriteQueue = communityDataWriteQueue.catch(() => {}).then(() => AsyncStorage.setItem(COMMUNITY_DATA_KEY, serialized)).catch(() => {});
  }, [communityDataReady, residentNotificationPreferences]);

  useEffect(() => {
    if (!communityDataReady) return;
    if (authenticatedUser?.role === 'resident') syncScheduledEventReminders(communityEvents, residentNotificationPreferences.eventRemindersEnabled).catch(() => {});
  }, [communityDataReady, communityEvents, residentNotificationPreferences.eventRemindersEnabled, authenticatedUser?.role]);

  const changeEventReminderPreference = async (enabled) => {
    if (enabled) {
      try {
        const granted = await requestEventReminderPermission();
        if (!granted) {
          showAlert('Notifications are off', 'Allow notifications in your device settings to receive event reminders.');
          return;
        }
      } catch {
        showAlert('Unable to enable reminders', 'Check your notification permissions in device settings.');
        return;
      }
    }
    try{await updateResidentProfile(authToken,{preferences:{eventReminders:enabled}});setResidentNotificationPreferences((current) => ({ ...current, eventRemindersEnabled: enabled }));}
    catch(error){showAlert('Unable to save reminder preference',error.message||'Please try again.');}
  };

  const handleLogin = async (email, password, role) => {
    const result = await signIn(email, password);
    if (result.user.role !== role) {
      // End the session the server just opened so it does not linger unused.
      signOut(result.token).catch(()=>{});
      throw new Error('These credentials do not match the selected account type.');
    }
    if(result.user.role==='resident'&&registrationResult?.email?.toLowerCase()===email.trim().toLowerCase()){
      setRegistrationResult(null);
      AsyncStorage.removeItem(REGISTRATION_STATUS_KEY).catch(()=>{});
    }
    setAuthToken(result.token);
    setAuthenticatedUser(result.user);
    setResidentProfile(result.user.role === 'resident' ? result.user : null);
    setScreen(result.user.role === 'admin' ? 'adminDashboard' : 'home');
  };

  const handleProfileUpdate=async(updates)=>{
    await updateResidentProfile(authToken,updates);
    if(typeof updates.preferences?.eventReminders==='boolean'){setResidentNotificationPreferences((current)=>({...current,eventRemindersEnabled:updates.preferences.eventReminders}));}
    setResidentProfile((current) => {
      const profile = { ...(current || authenticatedUser), ...updates };
      const fullName = [profile.firstName, profile.middleName, profile.lastName, profile.suffix].filter(Boolean).join(' ');
      const address = [profile.houseNumber, profile.street, profile.purok].filter(Boolean).join(', ');
      return {
        ...profile,
        fullName: fullName || profile.fullName || '',
        contactNumber: profile.contactNumber ?? profile.mobile,
        address: address || profile.address || '',
      };
    });
    return true;
  };
  const handleLogout=async()=>{
    // Always leave the account on this device, even if the server cannot be
    // reached. The token lives only in memory, and the server session expires
    // on its own after 12 hours.
    try{if(authToken)await signOut(authToken);}catch(error){console.warn('[auth] sign-out request failed',error?.message||error);}
    setAuthenticatedUser(null);setAuthToken(null);setScreen('login');
    setResidentProfile(null);
    setAdminSummaryCounts({});setAdminRecentActivities([]);setAdminActivityHistory([]);setAdminDashboardError('');
  };

  const handleRegistration = async (application) => {
    const result=await registerResident(application);
    const savedApplication={...result,email:application.email};
    setRegistrationResult(savedApplication);
    AsyncStorage.setItem(REGISTRATION_STATUS_KEY,JSON.stringify(savedApplication)).catch(()=>{});
    setScreen('applicationStatus');
  };

  if (!authenticatedUser) {
    if(screen==='register') return <RegistrationScreen key={registrationInitialEmail} initialEmail={registrationInitialEmail} onBack={() => {setRegistrationInitialEmail('');setScreen('login');}} onSubmit={handleRegistration} />;
    if(screen==='applicationStatus'&&registrationResult) return <RegistrationStatusScreen application={registrationResult} onBackToLogin={()=>{setRegistrationInitialEmail('');setScreen('login');}} onStartAgain={(email)=>{setRegistrationInitialEmail(email||'');setScreen('register');}} onStatusUpdate={(updates)=>{const updated={...registrationResult,...updates};setRegistrationResult(updated);AsyncStorage.setItem(REGISTRATION_STATUS_KEY,JSON.stringify(updated)).catch(()=>{});}} />;
    return <LoginScreen onLogin={handleLogin} hasRegistrationApplication={Boolean(registrationResult?.statusToken)} onCheckApplicationStatus={()=>setScreen('applicationStatus')} onCreateAccount={(email='') => {setRegistrationInitialEmail(email);setScreen('register');}} onRecoverPassword={async(identity)=>{await recoverPassword(identity);showAlert('Password updated','Your password has been changed. Sign in using your new password.');}} />;
  }

  if (authenticatedUser.role === 'resident') {
    if (screen === 'documents') {
      return <RequestDocumentsScreen authToken={authToken} accountData={residentProfile || authenticatedUser} requestNotificationCount={requestNotificationCount} onBack={() => setScreen('home')} onNavigate={(tab) => {
        if (tab === 'Home') setScreen('home');
        else if (tab === 'Documents') setScreen('documents');
        else if (tab === 'My Requests') setScreen('tracking');
        else if (tab === 'News') setScreen('announcements');
        else if (tab === 'Profile') setScreen('profile');
      }} />;
    }
    if (screen === 'incidentHistory') return <IncidentReportHistoryScreen authToken={authToken} onBack={() => setScreen('home')} />;
    if (screen === 'incident') return <IncidentReportScreen authToken={authToken} onSubmitted={() => {}} onViewHistory={() => setScreen('incidentHistory')} onBack={() => setScreen('home')} />;
    if (screen === 'calendar') return <CommunityCalendarScreen onBack={() => setScreen('home')} onNavigate={(tab) => { if (tab === 'Home') setScreen('home'); else if (tab === 'Documents') setScreen('documents'); else if (tab === 'My Requests') setScreen('tracking'); else if (tab === 'News') setScreen('announcements'); else if (tab === 'Profile') setScreen('profile'); }} eventData={communityEvents} eventDataLoading={communityEventsLoad.loading} eventDataError={communityEventsLoad.error} onRetryEvents={retryCommunityEvents} residentRemindersEnabled={residentNotificationPreferences.eventRemindersEnabled} requestNotificationCount={requestNotificationCount} />;
    if (screen === 'emergencyContacts') return <EmergencyContactsScreen onBack={() => setScreen('home')} />;
    if (screen === 'tracking') {
      return <DocumentRequestTrackingScreen
        authToken={authToken}
        requestNotificationCount={requestNotificationCount}
        onBack={() => setScreen('home')}
        onNavigate={(tab) => {
          if (tab === 'Home') setScreen('home');
          else if (tab === 'Documents') setScreen('documents');
          else if (tab === 'My Requests') setScreen('tracking');
          else if (tab === 'News') setScreen('announcements');
          else if (tab === 'Profile') setScreen('profile');
        }}
      />;
    }
    if (screen === 'profile') {
      return <ProfileScreen
        token={authToken}
        requestNotificationCount={requestNotificationCount}
        accountData={residentProfile || authenticatedUser}
        onProfileLoaded={(profile) => setResidentProfile((current) => ({ ...(current || authenticatedUser), ...profile, contactNumber: profile.contactNumber }))}
        onSaveProfile={handleProfileUpdate}
        onLogout={handleLogout}
        eventRemindersEnabled={residentNotificationPreferences.eventRemindersEnabled}
        onEventRemindersChange={changeEventReminderPreference}
        onEventRemindersLoaded={handleEventRemindersLoaded}
        onNavigate={(tab) => {
          if (tab === 'Home') setScreen('home');
          else if (tab === 'Documents') setScreen('documents');
          else if (tab === 'My Requests') setScreen('tracking');
          else if (tab === 'News') setScreen('announcements');
        }}
      />;
    }
    if (screen === 'announcements') return <AnnouncementsScreen onBack={() => setScreen('home')} announcementData={residentAnnouncements} announcementDataLoading={residentAnnouncementsLoad.loading} announcementDataError={residentAnnouncementsLoad.error} onRetryAnnouncements={retryResidentAnnouncements} requestNotificationCount={requestNotificationCount} onNavigate={(tab) => {
      if (tab === 'Home') setScreen('home');
      else if (tab === 'Documents') setScreen('documents');
      else if (tab === 'My Requests') setScreen('tracking');
      else if (tab === 'News') setScreen('announcements');
      else if (tab === 'Profile') setScreen('profile');
    }} />;
    return <HomeScreen
      onRequestDocuments={() => setScreen('documents')}
      onReportIncident={() => setScreen('incident')}
      onIncidentHistory={() => setScreen('incidentHistory')}
      onCommunityCalendar={() => setScreen('calendar')}
      onEmergencyContacts={() => setScreen('emergencyContacts')}
      onMyRequests={() => setScreen('tracking')}
      onProfile={() => setScreen('profile')}
      onAnnouncements={() => setScreen('announcements')}
      announcementData={residentAnnouncements}
      announcementsLoading={residentAnnouncementsLoad.loading}
      announcementsLoaded={residentAnnouncementsLoad.loaded}
      announcementsError={residentAnnouncementsLoad.error}
      onRetryAnnouncements={retryResidentAnnouncements}
      accountData={residentProfile || authenticatedUser}
      requestNotificationCount={requestNotificationCount}
    />;
  }

  if (authenticatedUser.role === 'admin') {
    const adminTab = screen === 'adminVerify' ? 'Verify'
      : screen === 'adminRequests' ? 'Requests'
      : screen === 'adminIncidents' ? 'Reports'
        : screen === 'adminAnnouncements' ? 'Announcements'
          : screen === 'adminCalendar' ? 'Calendar'
          : screen === 'adminEmergencyContacts' ? 'Contacts'
            : screen === 'adminProfile' ? 'Profile' : 'Home';
    if (screen === 'adminActivity' || screen === 'adminActivityDetail') {
      return <AdminActivityScreen token={authToken} activities={screen === 'adminActivityDetail' ? [...adminRecentActivities,...adminActivityHistory] : adminActivityHistory} activityId={screen === 'adminActivityDetail' ? selectedAdminActivityId : null} loadError={adminDashboardError} onActivityPress={(activityId)=>{setSelectedAdminActivityId(activityId);setScreen('adminActivityDetail');}} onRequestDecision={() => setAdminDashboardRefreshKey((value) => value + 1)} onBack={() => setScreen('adminDashboard')} />;
    }
    return (
      <AdminNavigationShell activeTab={adminTab} notificationCount={requestNotificationCount} onNotificationPress={() => { setAdminNotificationsOpen(true); setScreen('adminRequests'); }} onNavigate={(tab) => {
        const routes = { Home: 'adminDashboard', Verify: 'adminVerify', Requests: 'adminRequests', Reports: 'adminIncidents', Announcements: 'adminAnnouncements', Calendar: 'adminCalendar', Contacts: 'adminEmergencyContacts', Profile: 'adminProfile' };
        setScreen(routes[tab] || 'adminDashboard');
      }}>
        {adminTab === 'Home' ? <AdminDashboardScreen
          onViewAll={() => setScreen('adminActivity')}
          onSettingsPress={() => setScreen('adminProfile')}
          summaryCounts={adminSummaryCounts}
          recentActivities={adminRecentActivities}
          loadError={adminDashboardError}
          loading={adminDashboardLoading}
          onRefresh={() => {setAdminDashboardLoading(true);setAdminDashboardRefreshKey((value) => value + 1);}}
          onCardPress={(label) => {
            const destinations = {
              'Pending document requests': ['adminRequests', 'Pending'],
              'Approved requests': ['adminRequests', 'Approved'],
              'Pending Resident Accounts': ['adminVerify'],
              'New incident reports': ['adminIncidents'],
              'Published announcements': ['adminAnnouncements'],
            };
            const [destination, filter] = destinations[label] || ['adminDashboard'];
            setAdminRequestFilter(filter || 'All');
            setScreen(destination);
          }}
          onActivityPress={(activityId) => {
            setSelectedAdminActivityId(activityId);
            setScreen('adminActivityDetail');
          }}
        /> : null}
        {adminTab === 'Verify' ? <AdminResidentVerificationScreen token={authToken} /> : null}
        {adminTab === 'Requests' ? <AdminDocumentRequestsScreen embedded token={authToken} initialFilter={adminRequestFilter} initialSelectedId={adminSelectedRequestId} onInitialSelectedIdHandled={() => setAdminSelectedRequestId(null)} notificationsOpen={adminNotificationsOpen} onNotificationsClose={() => setAdminNotificationsOpen(false)} onPaymentNotificationPress={(requestId, type) => { setAdminSelectedRequestId(requestId); setAdminRequestFilter(type === 'payment_submission' ? 'Pending Payment Verification' : 'Pending Review'); setAdminNotificationsOpen(false); setScreen('adminRequests'); }} onBack={() => setScreen('adminDashboard')} /> : null}
        {adminTab === 'Reports' ? <AdminIncidentReportsScreen embedded token={authToken} onBack={() => setScreen('adminDashboard')} /> : null}
        {adminTab === 'Announcements' ? <AdminAnnouncementsScreen embedded token={authToken} onBack={() => setScreen('adminDashboard')} /> : null}
        {adminTab === 'Calendar' ? <AdminCommunityCalendarScreen embedded token={authToken} onBack={() => setScreen('adminDashboard')} eventData={communityEvents} onEventsChange={setCommunityEvents} onEventChangeNotice={(event, change) => {
          if (residentNotificationPreferences.eventRemindersEnabled) sendLocalEventChangeNotification(event, change).catch(() => {});
        }} /> : null}
        {adminTab === 'Contacts' ? <AdminEmergencyContactsScreen token={authToken} /> : null}
        {adminTab === 'Profile' ? <ProfileScreen accountType="administrator" token={authToken} accountData={authenticatedUser} showBottomNavigation={false} onLogout={handleLogout} onNavigate={(tab) => {
          const routes = { Home: 'adminDashboard', Verify: 'adminVerify', Requests: 'adminRequests', Reports: 'adminIncidents', Announcements: 'adminAnnouncements', Calendar: 'adminCalendar', Contacts: 'adminEmergencyContacts', Profile: 'adminProfile' };
          setScreen(routes[tab] || 'adminProfile');
        }} /> : null}
      </AdminNavigationShell>
    );
  }
  return <LoginScreen onLogin={handleLogin} />;
}