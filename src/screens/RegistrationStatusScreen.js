import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { activateResidentAccount, getRegistrationApplicationStatus, issueResidentActivationToken } from '../services/authApi';

const C = { bg: '#F7F5EC', white: '#fff', primary: '#244C3B', text: '#303A35', muted: '#5F6A63', border: '#D8DED5', sage: '#DCE8DE', amber: '#806521', red: '#9C3D32' };

export default function RegistrationStatusScreen({ application, onBackToLogin, onStartAgain, onStatusUpdate }) {
  const [status, setStatus] = useState(application.status || 'Pending');
  const [rejectionReason, setRejectionReason] = useState(application.rejectionReason || '');
  const [adminRemarks, setAdminRemarks] = useState(application.adminRemarks || application.rejectionReason || '');
  const [submittedAt, setSubmittedAt] = useState(application.submittedAt || null);
  const [activationRequired, setActivationRequired] = useState(Boolean(application.activationRequired));
  const [activationComplete, setActivationComplete] = useState(Boolean(application.activatedAt));
  const [activationToken, setActivationToken] = useState('');
  const [activationExpiresAt, setActivationExpiresAt] = useState(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [activationBusy, setActivationBusy] = useState(false);
  const [activationError, setActivationError] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const statusUpdateCallback = useRef(onStatusUpdate);

  useEffect(() => {
    statusUpdateCallback.current = onStatusUpdate;
  }, [onStatusUpdate]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    setNotFound(false);
    try {
      const result = await getRegistrationApplicationStatus(application.applicationId, application.statusToken);
      setStatus(result.status);
      setRejectionReason(result.rejectionReason || '');
      setAdminRemarks(result.adminRemarks || result.rejectionReason || '');
      setSubmittedAt(result.submittedAt || null);
      setActivationRequired(Boolean(result.activationRequired));
      setActivationComplete(Boolean(result.activatedAt));
      if (!result.activationRequired) setActivationToken('');
      statusUpdateCallback.current?.({ status: result.status, rejectionReason: result.rejectionReason || '', adminRemarks: result.adminRemarks || result.rejectionReason || '', submittedAt: result.submittedAt, activationRequired: Boolean(result.activationRequired), activatedAt: result.activatedAt || null });
    } catch (requestError) {
      if (requestError.status === 404) setNotFound(true);
      setError(requestError.message || 'Unable to check your application status.');
    } finally {
      setLoading(false);
    }
  }, [application.applicationId, application.statusToken]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) refresh();
    });
    return () => { active = false; };
  }, [refresh]);

  const requestActivationToken = async () => {
    setActivationBusy(true);
    setActivationError('');
    try {
      const result = await issueResidentActivationToken(application.applicationId, application.statusToken);
      setActivationToken(result.activationToken);
      setActivationExpiresAt(result.expiresAt);
      setPassword('');
      setConfirmPassword('');
    } catch (requestError) {
      setActivationError(requestError.message || 'Unable to start account activation.');
    } finally {
      setActivationBusy(false);
    }
  };

  const submitActivation = async () => {
    if (password.length < 8 || password.length > 256) {
      setActivationError('Choose a password with 8 to 256 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setActivationError('The passwords do not match.');
      return;
    }
    setActivationBusy(true);
    setActivationError('');
    try {
      const result = await activateResidentAccount(application.applicationId, activationToken, password);
      setActivationComplete(true);
      setActivationRequired(false);
      setActivationToken('');
      setPassword('');
      setConfirmPassword('');
      onStatusUpdate?.({ activatedAt: result.activatedAt, activationRequired: false });
    } catch (requestError) {
      if (requestError.status === 410 || requestError.status === 400) setActivationToken('');
      setActivationError(requestError.message || 'Unable to activate your account.');
    } finally {
      setActivationBusy(false);
    }
  };

  const statusCopy = status === 'Approved'
    ? activationRequired
      ? 'Your application is approved. Set a password to activate your resident account before signing in.'
      : 'Your application is approved and your resident account is active. You can sign in now.'
    : status === 'Rejected'
      ? 'Your application was rejected. Review the administrator’s reason below, correct your information, and submit a new application.'
      : 'Your application was submitted successfully. Your account is not active yet. Please wait for administrator verification and approval. Email and push notifications are not configured; check your status here.';
  const statusColor = status === 'Approved' ? C.primary : status === 'Rejected' ? C.red : C.amber;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>RESIDENT REGISTRATION</Text>
        <Text style={styles.title}>{notFound ? 'Application not found' : status === 'Pending' ? 'Application submitted' : 'Application status'}</Text>
        {notFound ? <Text accessibilityRole="alert" style={styles.body}>We could not verify this application with the saved tracking details. Check the application reference and try again. No new application has been created.</Text> : <Text style={styles.body}>{statusCopy}</Text>}
        {!notFound ? <View style={styles.details}>
          <Text style={styles.label}>Application ID</Text>
          <Text selectable style={styles.value}>EB-{String(application.applicationId).padStart(6, '0')}</Text>
          <Text style={styles.label}>Status</Text>
          <Text style={[styles.status, { color: statusColor }]}>{status}</Text>
          <Text style={styles.label}>Submitted</Text>
          <Text style={styles.value}>{submittedAt ? new Date(submittedAt).toLocaleString() : 'Just submitted'}</Text>
        </View> : null}
        {!notFound && status === 'Rejected' && rejectionReason ? <View style={styles.reason}><Text style={styles.label}>Administrator’s rejection reason</Text><Text style={styles.value}>{rejectionReason}</Text></View> : null}
        {!notFound && status !== 'Rejected' && adminRemarks ? <View style={styles.reason}><Text style={styles.label}>Administrator remarks</Text><Text style={styles.value}>{adminRemarks}</Text></View> : null}
        {!notFound && status === 'Approved' && activationRequired && !activationComplete ? <View style={styles.activation}>
          <Text style={styles.activationTitle}>Activate your account</Text>
          <Text style={styles.activationCopy}>Request a single-use activation token, then choose your password. The token expires in 30 minutes.</Text>
          {!activationToken ? <Pressable accessibilityRole="button" disabled={activationBusy} onPress={requestActivationToken} style={[styles.primary, activationBusy && styles.disabled]}>{activationBusy ? <ActivityIndicator color={C.white} /> : <Text style={styles.primaryText}>Request activation token</Text>}</Pressable> : <>
            <Text style={styles.expiry}>Use this one-time token until {new Date(activationExpiresAt).toLocaleTimeString()}:</Text>
            <Text selectable style={styles.token}>{activationToken}</Text>
            <Text style={styles.label}>Create password</Text>
            <TextInput accessibilityLabel="Create password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="new-password" placeholder="At least 8 characters" style={styles.input} />
            <Text style={styles.label}>Confirm password</Text>
            <TextInput accessibilityLabel="Confirm password" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry autoCapitalize="none" autoComplete="new-password" placeholder="Enter the same password again" style={styles.input} />
            <Pressable accessibilityRole="button" disabled={activationBusy} onPress={submitActivation} style={[styles.primary, activationBusy && styles.disabled]}>{activationBusy ? <ActivityIndicator color={C.white} /> : <Text style={styles.primaryText}>Activate account</Text>}</Pressable>
          </>}
          {activationError ? <Text accessibilityRole="alert" style={styles.error}>{activationError}</Text> : null}
        </View> : null}
        {!notFound && status === 'Approved' && activationComplete ? <View style={styles.success}><Text style={styles.value}>Account activation is complete. Sign in with your new password.</Text></View> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <Pressable accessibilityRole="button" disabled={loading} onPress={refresh} style={[styles.primary, loading && styles.disabled]}>
          {loading ? <ActivityIndicator color={C.white} /> : <Text style={styles.primaryText}>{notFound ? 'Try again' : 'Refresh status'}</Text>}
        </Pressable>
        {!notFound && status === 'Rejected' ? <Pressable accessibilityRole="button" onPress={() => onStartAgain(application.email)} style={styles.secondary}><Text style={styles.secondaryText}>Start a corrected application</Text></Pressable> : null}
        <Pressable accessibilityRole="button" onPress={onBackToLogin} style={styles.link}><Text style={styles.linkText}>Back to sign in</Text></Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 20, paddingTop: 34, paddingBottom: 40 },
  card: { backgroundColor: C.white, borderColor: C.border, borderWidth: 1, borderRadius: 16, padding: 22 },
  eyebrow: { color: C.primary, fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  title: { color: C.text, fontSize: 25, fontWeight: '700', marginTop: 9 },
  body: { color: C.muted, fontSize: 14, lineHeight: 21, marginTop: 10 },
  details: { backgroundColor: '#F8FAF7', borderRadius: 10, padding: 13, marginTop: 20 },
  label: { color: C.muted, fontSize: 12, fontWeight: '600', marginTop: 8 },
  value: { color: C.text, fontSize: 14, lineHeight: 20, marginTop: 3 },
  status: { fontSize: 15, fontWeight: '700', marginTop: 3 },
  reason: { backgroundColor: '#F5E8E4', borderRadius: 10, padding: 13, marginTop: 12 },
  activation: { backgroundColor: '#F8FAF7', borderRadius: 10, padding: 13, marginTop: 12 },
  activationTitle: { color: C.text, fontSize: 16, fontWeight: '700' },
  activationCopy: { color: C.muted, fontSize: 13, lineHeight: 19, marginTop: 5, marginBottom: 8 },
  expiry: { color: C.muted, fontSize: 12, marginTop: 8, marginBottom: 3 },
  token: { color: C.text, fontFamily: 'monospace', fontSize: 12, lineHeight: 18, backgroundColor: C.bg, padding: 10, borderRadius: 8, marginBottom: 8 },
  input: { minHeight: 46, borderWidth: 1, borderColor: C.border, borderRadius: 9, paddingHorizontal: 11, color: C.text, marginTop: 3, marginBottom: 8 },
  success: { backgroundColor: C.sage, borderRadius: 10, padding: 13, marginTop: 12 },
  error: { color: C.red, fontSize: 13, marginTop: 12 },
  primary: { minHeight: 48, borderRadius: 10, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  primaryText: { color: C.white, fontWeight: '700', fontSize: 14 },
  secondary: { minHeight: 48, borderRadius: 10, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  secondaryText: { color: C.primary, fontWeight: '700', fontSize: 14 },
  link: { alignItems: 'center', paddingVertical: 14 },
  linkText: { color: C.primary, fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.7 },
});
