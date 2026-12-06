import { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { getResidentProfile } from '../services/authApi';
import { BottomNavigation } from './HomeScreen';

import { showAlert } from '../utils/dialogs';
const C = {
  bg: '#F7F5EC', white: '#FFFFFF', green: '#244C3B', text: '#303A35',
  muted: '#5F6A63', border: '#D8DED5', sage: '#DCE8DE', gold: '#B69A5A',
};

const INITIAL_PROFILE = {
  fullName: '',
  firstName: '',
  middleName: '',
  lastName: '',
  suffix: '',
  email: '',
  mobile: '',
  birthDate: 'Not provided',
  gender: 'Not provided',
  houseNumber: 'Not provided',
  street: 'Not provided',
  purok: 'Not provided',
  municipality: 'Indang',
  province: 'Cavite',
};

const PROFILE_FIELDS = [
  { key: 'firstName', label: 'First name', section: 'personal' },
  { key: 'middleName', label: 'Middle name', section: 'personal' },
  { key: 'lastName', label: 'Last name', section: 'personal' },
  { key: 'suffix', label: 'Suffix', section: 'personal' },
  { key: 'email', label: 'Email address', section: 'personal', keyboardType: 'email-address' },
  { key: 'mobile', label: 'Mobile number', section: 'personal', keyboardType: 'phone-pad' },
  { key: 'birthDate', label: 'Date of birth', section: 'personal' },
  { key: 'gender', label: 'Gender', section: 'personal' },
  { key: 'houseNumber', label: 'House number', section: 'address' },
  { key: 'street', label: 'Street', section: 'address' },
  { key: 'purok', label: 'Purok / Sitio', section: 'address' },
  { key: 'municipality', label: 'Municipality', section: 'address' },
  { key: 'province', label: 'Province', section: 'address' },
];

function Section({ title, description, icon, expanded, onPress, children }) {
  return (
    <View style={s.sectionCard}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={onPress} style={s.sectionToggle}>
        <View style={s.sectionIcon}><Text style={s.sectionIconText}>{icon}</Text></View>
        <View style={s.sectionCopy}>
          <Text style={s.sectionTitle}>{title}</Text>
          <Text style={s.sectionDescription}>{description}</Text>
        </View>
        <Text style={s.chevron}>{expanded ? '⌃' : '›'}</Text>
      </Pressable>
      {expanded ? <View style={s.sectionContent}>{children}</View> : null}
    </View>
  );
}

export default function ProfileScreen({ onNavigate, onLogout, onSaveProfile, eventRemindersEnabled = false, onEventRemindersChange, onEventRemindersLoaded, accountType = 'resident', accountData, token, showBottomNavigation = true, requestNotificationCount = 0 }) {
  const initialProfile = accountType === 'administrator'
    ? { ...INITIAL_PROFILE, email: accountData?.email || '', fullName: accountData?.fullName || '' }
    : { ...INITIAL_PROFILE, fullName: accountData?.fullName || '', firstName: accountData?.firstName || '', middleName: accountData?.middleName || '', lastName: accountData?.lastName || '', suffix: accountData?.suffix || '', email: accountData?.email || '', mobile: accountData?.contactNumber || '', birthDate: accountData?.birthdate || 'Not provided', gender: accountData?.gender || 'Not provided', houseNumber: accountData?.houseNumber || '', street: accountData?.street || '', purok: accountData?.purok || 'Not provided' };
  const [profile, setProfile] = useState(initialProfile);
  const [draft, setDraft] = useState(initialProfile);
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState('personal');
  const [announcementNotifications, setAnnouncementNotifications] = useState(true);
  const [requestNotifications, setRequestNotifications] = useState(true);
  const [profileError, setProfileError] = useState('');
  useEffect(() => { if (accountType !== 'resident' || !token) return undefined; let active = true; getResidentProfile(token).then(({ profile: resident }) => { if (!active) return; const next = { fullName: resident.fullName, firstName: resident.firstName, middleName: resident.middleName, lastName: resident.lastName, suffix: resident.suffix, email: resident.email, mobile: resident.contactNumber, birthDate: resident.birthdate, gender: resident.gender, houseNumber: resident.houseNumber, street: resident.street, purok: resident.purok, municipality: 'Indang', province: 'Cavite' }; setProfile(next); setDraft(next); setAnnouncementNotifications(resident.preferences.announcements); setRequestNotifications(resident.preferences.documentRequests); onEventRemindersLoaded?.(resident.preferences.eventReminders); }).catch((error) => { if (active) setProfileError(error.message || 'Unable to load profile.'); }); return () => { active = false; }; }, [accountType, token, onEventRemindersLoaded]);

  const displayName = accountType === 'administrator'
    ? (accountData?.fullName?.trim() || accountData?.email || '')
    : (profile.fullName || 'Resident');
  const displayEmail = accountType === 'administrator' ? (accountData?.email || '') : profile.email;
  const toggleSection = (section) => setExpanded((current) => current === section ? null : section);
  const startEditing = () => {
    setDraft(profile);
    setEditing(true);
    setExpanded('personal');
  };
  const cancelEditing = () => {
    setDraft(profile);
    setEditing(false);
  };
  const saveEditing = async () => { if (accountType !== 'resident' || !onSaveProfile) return; try { await onSaveProfile({ firstName: draft.firstName, middleName: draft.middleName, lastName: draft.lastName, suffix: draft.suffix, gender: draft.gender, houseNumber: draft.houseNumber, street: draft.street, purok: draft.purok, contactNumber: draft.mobile, preferences: { announcements: announcementNotifications, documentRequests: requestNotifications, eventReminders: eventRemindersEnabled } }); const saved = { ...draft, fullName: [draft.firstName, draft.middleName, draft.lastName, draft.suffix].filter(Boolean).join(' ') }; setProfile(saved); setDraft(saved); setEditing(false); setProfileError(''); showAlert('Profile saved', 'Your changes are saved to your account.'); } catch (error) { setProfileError(error.message || 'Unable to save profile.'); } };
  const confirmLogout = () => showAlert(
    'Log out?',
    'You will return to the sign-in screen.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log Out', style: 'destructive', onPress: onLogout },
    ],
  );
  const renderField = (field) => {
    const value = accountType === 'administrator' && field.key === 'email'
      ? (accountData?.email || '')
      : editing ? draft[field.key] : profile[field.key];
    return (
      <View key={field.key} style={s.fieldRow}>
        <Text style={s.fieldLabel}>{field.label}</Text>
        {editing && !['email', 'birthDate'].includes(field.key) ? (
          <TextInput
            accessibilityLabel={field.label}
            value={value}
            onChangeText={(text) => setDraft((current) => ({ ...current, [field.key]: text }))}
            keyboardType={field.keyboardType || 'default'}
            autoCapitalize={field.keyboardType === 'email-address' ? 'none' : 'words'}
            style={s.input}
            placeholder={`Enter ${field.label.toLowerCase()}`}
            placeholderTextColor="#849087"
          />
        ) : <Text style={s.fieldValue}>{value}</Text>}
      </View>
    );
  };

  return (
    <View style={s.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.white} />
      <View style={s.header}>
        <View style={s.brandMark}><Text style={s.brandMarkText}>{'\u2302'}</Text></View>
        <View>
          <Text style={s.brandName}>e-Barangay</Text>
          <Text style={s.brandLocation}>Indang, Cavite</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={s.pageHeading}>
          <View>
            <Text style={s.pageTitle}>Profile</Text>
            <Text style={s.pageSubtitle}>{accountType === 'administrator' ? 'Administrator account' : 'Your resident account'}</Text>
          </View>
        </View>

        <View style={s.profileCard}>
          <View style={s.profileIdentity}>
            <View style={s.avatar}><Text style={s.avatarText}>{((displayName.trim() || displayEmail.split('@')[0] || 'R').split(/\s+/).map((part) => part[0]).join('').slice(0, 2)).toUpperCase()}</Text></View>
            <View style={s.profileSummary}>
              <Text style={s.residentName}>{displayName}</Text>
              <Text style={s.contactText}>{displayEmail || profile.mobile}</Text>
              <Text style={s.locationText}>{[profile.purok && profile.purok !== 'Not provided' ? `Purok ${profile.purok}` : null, profile.municipality, profile.province].filter(Boolean).join(', ')}</Text>
            </View>
          </View>
          <View style={s.profileCardFooter}>
            <View style={s.profileTag}><Text style={s.profileTagText}>{accountType === 'administrator' ? 'Administrator' : 'Profile'}</Text></View>
            {!editing && accountType === 'resident' ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Edit Profile" onPress={startEditing} style={s.editButton}>
                <Text style={s.editButtonText}>Edit Profile</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {profileError ? <Text style={s.profileError}>{profileError}</Text> : null}
        {editing ? (
          <View style={s.editActions}>
            <Pressable accessibilityRole="button" onPress={cancelEditing} style={s.cancelButton}><Text style={s.cancelText}>Cancel</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={saveEditing} style={s.saveButton}><Text style={s.saveText}>Save changes</Text></Pressable>
          </View>
        ) : null}

        <Text style={s.groupHeading}>PERSONAL INFORMATION</Text>
        <Section title="Personal Information" description="Name, birthdate, gender and contact details" icon={"\u25c9"} expanded={expanded === 'personal'} onPress={() => toggleSection('personal')}>
          {PROFILE_FIELDS.filter((field) => field.section === 'personal').map(renderField)}
        </Section>
        {accountType === 'resident' ? (
        <Section title="Address Information" description="House number, street and locality" icon={"\u2316"} expanded={expanded === 'address'} onPress={() => toggleSection('address')}>
            {PROFILE_FIELDS.filter((field) => field.section === 'address').map(renderField)}
          </Section>
        ) : null}
        <Text style={[s.groupHeading, s.secondGroupHeading]}>ACCOUNT &amp; PREFERENCES</Text>
        <Section title="Account & Security" description="Password and account protection" icon={"\u25a3"} expanded={expanded === 'security'} onPress={() => toggleSection('security')}>
          <View style={s.infoRow}><Text style={s.fieldLabel}>Sign-in method</Text><Text style={s.fieldValue}>{accountType === 'administrator' ? 'Administrator account' : 'Email or mobile number'}</Text></View>
          <View style={s.securityNote}><Text style={s.securityNoteText}>{accountType === 'administrator' ? 'Administrator account access is active.' : 'Password and account recovery options are managed through your account sign-in.'}</Text></View>
        </Section>
        <Section title="Notification Settings" description={accountType === 'administrator' ? 'Manage administrator notifications' : 'Announcements, requests and event reminders'} icon={"\u2022"} expanded={expanded === 'notifications'} onPress={() => toggleSection('notifications')}>
          <View style={s.notificationRow}>
            <View style={s.notificationCopy}>
              <Text style={s.fieldValue}>Announcements</Text>
              <Text style={s.notificationHint}>Community notices and advisories</Text>
            </View>
            <Switch accessibilityLabel="Announcement notifications" value={announcementNotifications} onValueChange={async(value)=>{setAnnouncementNotifications(value);if(accountType==='resident'){try{await onSaveProfile?.({preferences:{announcements:value}});}catch(error){setAnnouncementNotifications(!value);setProfileError(error.message||'Unable to save preference.');}}}} trackColor={{ false: '#C9D0C9', true: '#A8C1AE' }} thumbColor={announcementNotifications ? C.green : '#F7F8F6'} />
          </View>
          <View style={s.notificationRow}>
            <View style={s.notificationCopy}>
              <Text style={s.fieldValue}>Document requests</Text>
              <Text style={s.notificationHint}>Updates about request status</Text>
            </View>
            <Switch accessibilityLabel="Document request notifications" value={requestNotifications} onValueChange={async(value)=>{setRequestNotifications(value);if(accountType==='resident'){try{await onSaveProfile?.({preferences:{documentRequests:value}});}catch(error){setRequestNotifications(!value);setProfileError(error.message||'Unable to save preference.');}}}} trackColor={{ false: '#C9D0C9', true: '#A8C1AE' }} thumbColor={requestNotifications ? C.green : '#F7F8F6'} />
          </View>
          {accountType === 'resident' ? (
            <View style={s.notificationRow}>
              <View style={s.notificationCopy}>
                <Text style={s.fieldValue}>Event reminders</Text>
                <Text style={s.notificationHint}>Upcoming community events</Text>
              </View>
              <Switch accessibilityLabel="Event reminders" value={eventRemindersEnabled} onValueChange={(enabled) => onEventRemindersChange?.(enabled)} trackColor={{ false: '#C9D0C9', true: '#A8C1AE' }} thumbColor={eventRemindersEnabled ? C.green : '#F7F8F6'} />
            </View>
          ) : null}
        </Section>
        <Section title="About the Application" description="Application information and version" icon="i" expanded={expanded === 'about'} onPress={() => toggleSection('about')}>
          <Text style={s.aboutText}>e-Barangay brings community information and local services together in one place.</Text>
          <Text style={s.versionText}>e-Barangay · Version 1.0</Text>
        </Section>

        <Pressable accessibilityRole="button" onPress={confirmLogout} style={s.logoutButton}>
          <Text style={s.logoutIcon}>{'\u21aa'}</Text>
          <Text style={s.logoutText}>Log Out</Text>
        </Pressable>
      </ScrollView>
      {showBottomNavigation ? <BottomNavigation active="Profile" onChange={onNavigate} notificationCount={requestNotificationCount} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  header: { minHeight: 70, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border },
  brandMark: { width: 42, height: 42, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: C.sage },
  brandMarkText: { color: C.green, fontSize: 25, fontWeight: '700' },
  brandName: { color: C.green, fontSize: 20, lineHeight: 23, fontWeight: '700' },
  brandLocation: { color: C.muted, fontSize: 12, marginTop: 2 },
  content: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 28 },
  pageHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  pageTitle: { color: C.text, fontSize: 24, lineHeight: 30, fontWeight: '700' },
  pageSubtitle: { color: C.muted, fontSize: 13, marginTop: 3 },
  profileCard: { padding: 18, backgroundColor: C.green, borderRadius: 15, borderWidth: 1, borderColor: '#1D3E31', marginBottom: 24 },
  profileError: { color: '#8A3B32', fontSize: 12, marginBottom: 12 },
  profileIdentity: { flexDirection: 'row', alignItems: 'center', gap: 15 },
  avatar: { width: 78, height: 78, borderRadius: 39, backgroundColor: '#F3F1E6', borderWidth: 3, borderColor: 'rgba(255,255,255,0.6)', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: C.green, fontSize: 24, fontWeight: '700' },
  profileSummary: { flex: 1, minWidth: 0 },
  residentName: { color: C.white, fontSize: 19, lineHeight: 24, fontWeight: '700' },
  contactText: { color: '#E5ECE7', fontSize: 12, lineHeight: 17, marginTop: 4 },
  locationText: { color: '#E5ECE7', fontSize: 12, lineHeight: 17, marginTop: 2 },
  profileCardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 15, paddingTop: 13, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.22)' },
  profileTag: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.13)' },
  profileTagText: { color: '#E5ECE7', fontSize: 10, fontWeight: '600' },
  editButton: { minHeight: 38, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.58)', alignItems: 'center', justifyContent: 'center' },
  editButtonText: { color: C.white, fontSize: 13, fontWeight: '700' },
  groupHeading: { color: C.muted, fontSize: 11, letterSpacing: 1, fontWeight: '700', marginBottom: 9, marginLeft: 2 },
  secondGroupHeading: { marginTop: 14 },
  sectionCard: { marginBottom: 9, backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 10, overflow: 'hidden' },
  sectionToggle: { minHeight: 58, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 11 },
  sectionIcon: { width: 34, height: 34, borderRadius: 8, backgroundColor: C.sage, alignItems: 'center', justifyContent: 'center' },
  sectionIconText: { color: C.green, fontSize: 18, fontWeight: '700' },
  sectionCopy: { flex: 1, minWidth: 0 },
  sectionTitle: { color: C.text, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  sectionDescription: { color: C.muted, fontSize: 11, lineHeight: 15, marginTop: 2 },
  chevron: { color: C.muted, fontSize: 23, lineHeight: 25, paddingHorizontal: 5 },
  sectionContent: { paddingHorizontal: 15, paddingBottom: 14, borderTopWidth: 1, borderTopColor: '#EEF0EC' },
  fieldRow: { paddingTop: 12 },
  infoRow: { paddingTop: 13 },
  fieldLabel: { color: C.muted, fontSize: 12, fontWeight: '500' },
  fieldValue: { color: C.text, fontSize: 14, lineHeight: 20, marginTop: 3 },
  input: { minHeight: 42, marginTop: 5, paddingHorizontal: 11, paddingVertical: 8, color: C.text, fontSize: 14, borderWidth: 1, borderColor: C.border, borderRadius: 7, backgroundColor: '#FCFCFA' },
  inlineAction: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center', marginTop: 5, paddingRight: 8 },
  inlineActionText: { color: C.green, fontSize: 13, fontWeight: '700' },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 9, marginBottom: 12 },
  cancelButton: { minHeight: 42, paddingHorizontal: 16, borderRadius: 8, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: C.text, fontSize: 14, fontWeight: '600' },
  saveButton: { minHeight: 42, paddingHorizontal: 16, borderRadius: 8, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' },
  saveText: { color: C.white, fontSize: 14, fontWeight: '700' },
  securityNote: { marginTop: 12, padding: 11, borderRadius: 8, backgroundColor: '#F4F6F1' },
  securityNoteText: { color: C.muted, fontSize: 12, lineHeight: 18 },
  notificationRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 12 },
  notificationCopy: { flex: 1 },
  notificationHint: { color: C.muted, fontSize: 12, lineHeight: 17, marginTop: 3 },
  aboutText: { color: C.text, fontSize: 13, lineHeight: 20, paddingTop: 12 },
  versionText: { color: C.muted, fontSize: 11, marginTop: 10 },
  logoutButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 7, borderRadius: 9, borderWidth: 1, borderColor: '#D9B8B0', backgroundColor: '#FFFDFC' },
  logoutIcon: { color: '#8A3B32', fontSize: 19 },
  logoutText: { color: '#8A3B32', fontSize: 14, fontWeight: '700' },
});