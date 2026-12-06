import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BUTTON_CONTAINER, BUTTON_LABEL } from '../styles/buttonLayout';

import { showAlert } from '../utils/dialogs';
const COLORS = {
  background: '#F7F5EC', white: '#FFFFFF', primary: '#244C3B', text: '#303A35',
  muted: '#5F6A63', border: '#D8DED5', sage: '#DCE8DE', gold: '#B69A5A',
  danger: '#9C3D32', dangerBackground: '#F7EAE7',
};

function validateLogin(identity, password) {
  const errors = {};
  if (!identity.trim()) errors.identity = 'Enter an email address.';
  if (!password) errors.password = 'Enter your password.';
  return errors;
}

export default function LoginScreen({ onLogin, onCreateAccount, onRecoverPassword, hasRegistrationApplication = false, onCheckApplicationStatus }) {
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');
  const [selectedRole, setSelectedRole] = useState('resident');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [loginError, setLoginError] = useState('');
  const [focusedField, setFocusedField] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [recovery, setRecovery] = useState({ email: '', birthdate: '', idNumber: '', newPassword: '' });
  const [canResubmit, setCanResubmit] = useState(false);
  const passwordRef = useRef(null);
  const submittingRef = useRef(false);

  const handleLogin = async () => {
    Keyboard.dismiss();
    if (submittingRef.current) return;
    const nextErrors = validateLogin(identity, password);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    if (!onLogin) return;
    submittingRef.current = true;
    setIsLoading(true);
    try {
      await onLogin(identity.trim(), password, selectedRole);
    } catch (error) {
      setLoginError(error.message || 'Unable to sign in. Please try again.');
      setCanResubmit(error.verificationStatus === 'Rejected');
    } finally {
      submittingRef.current = false;
      setIsLoading(false);
    }
  };

  const submitRecovery = async () => {
    if (!recovery.email.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(recovery.birthdate.trim()) || !recovery.idNumber.trim() || recovery.newPassword.length < 8) {
      setRecoveryError('Enter your registered email, birthdate, ID number, and a password with at least 8 characters.');
      return;
    }
    setRecoveryBusy(true); setRecoveryError('');
    try {
      await onRecoverPassword?.({ ...recovery, email: recovery.email.trim(), birthdate: recovery.birthdate.trim(), idNumber: recovery.idNumber.trim() });
      setRecoveryOpen(false); setRecovery({ email: '', birthdate: '', idNumber: '', newPassword: '' });
    } catch (error) { setRecoveryError(error.message || 'Unable to verify your identity.'); }
    finally { setRecoveryBusy(false); }
  };
  const recoverPassword=()=>{setRecoveryError('');setRecovery((current)=>({...current,email:current.email||identity.trim()}));setRecoveryOpen(true);};
  const openEmergencyDialer = async () => {
    try {
      await Linking.openURL('tel:911');
    } catch {
      showAlert('Unable to open dialer', 'Please dial 911 from your phone for police, fire, or medical emergencies.');
    }
  };
  const updateIdentity = (value) => {
    setIdentity(value);
    setLoginError('');
    setCanResubmit(false);
    if (errors.identity) setErrors((current) => ({ ...current, identity: undefined }));
  };
  const updatePassword = (value) => {
    setPassword(value);
    setLoginError('');
    if (errors.password) setErrors((current) => ({ ...current, password: undefined }));
  };

  return (
    <View style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.branding}>
            <View style={styles.logoTile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Text style={styles.buildingIcon}>♜</Text>
              <View style={styles.buildingBase} />
            </View>
            <Text style={styles.appName}>e-Barangay</Text>
            <Text style={styles.tagline}>Your Community, Connected</Text>
            <Text style={styles.location}>Indang, Cavite</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.welcome}>Welcome back</Text>
            <Text style={styles.subtitle}>Sign in to your e-Barangay account.</Text>

            <View style={styles.roleGroup} accessibilityRole="radiogroup" accessibilityLabel="Choose account type">
              <Text style={styles.label}>Continue as</Text>
              <View style={styles.roleOptions}>
                {[
                  { value: 'resident', label: 'Resident' },
                  { value: 'admin', label: 'Administrator' },
                ].map((role) => {
                  const selected = selectedRole === role.value;
                  return (
                    <Pressable
                      key={role.value}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      onPress={() => setSelectedRole(role.value)}
                      style={[styles.roleOption, selected && styles.roleOptionSelected]}
                    >
                      <Text style={[styles.roleOptionText, selected && styles.roleOptionTextSelected]}>{role.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Email Address</Text>
              <TextInput
                accessibilityLabel="Email address"
                accessibilityHint={errors.identity || 'Enter your email address'}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                onBlur={() => setFocusedField(null)}
                onChangeText={updateIdentity}
                onFocus={() => setFocusedField('identity')}
                onSubmitEditing={() => passwordRef.current?.focus()}
                placeholder="Enter your email address"
                placeholderTextColor={COLORS.muted}
                returnKeyType="next"
                style={[styles.input, focusedField === 'identity' && styles.inputFocused, errors.identity && styles.inputError]}
                value={identity}
                textContentType="username"
              />
              {errors.identity ? <Text accessibilityRole="alert" style={styles.errorText}>{errors.identity}</Text> : null}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Password</Text>
              <View style={[styles.passwordWrap, focusedField === 'password' && styles.inputFocused, errors.password && styles.inputError]}>
                <TextInput
                  ref={passwordRef}
                  accessibilityLabel="Password"
                  accessibilityHint={errors.password || undefined}
                  onBlur={() => setFocusedField(null)}
                  onChangeText={updatePassword}
                  onFocus={() => setFocusedField('password')}
                  onSubmitEditing={handleLogin}
                  placeholder="Enter your password"
                  placeholderTextColor={COLORS.muted}
                  returnKeyType="go"
                  secureTextEntry={!showPassword}
                  style={styles.passwordInput}
                  value={password}
                  textContentType="password"
                />
                <Pressable
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  accessibilityRole="button"
                  accessibilityState={{ selected: showPassword }}
                  hitSlop={4}
                  onPress={() => setShowPassword((visible) => !visible)}
                  style={({ pressed }) => [styles.eyeButton, pressed && styles.pressed]}
                >
                  <Text style={styles.eyeLabel}>{showPassword ? 'Hide' : 'Show'}</Text>
                </Pressable>
              </View>
              {errors.password ? <Text accessibilityRole="alert" style={styles.errorText}>{errors.password}</Text> : null}
            </View>

            <Pressable accessibilityRole="button" accessibilityState={{ disabled: isLoading }} disabled={isLoading} onPress={handleLogin} style={({ pressed }) => [styles.primaryButton, pressed && !isLoading && styles.pressed, isLoading && styles.disabledButton]}>
              {isLoading ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.primaryButtonText}>Log In</Text>}
            </Pressable>
            {loginError ? <Text accessibilityRole="alert" style={styles.errorText}>{loginError}</Text> : null}
            {canResubmit ? <Pressable accessibilityRole="button" onPress={() => onCreateAccount?.(identity.trim())} style={({ pressed }) => [styles.resubmitButton, pressed && styles.pressed]}><Text style={styles.resubmitText}>Correct and resubmit application</Text></Pressable> : null}
            {hasRegistrationApplication ? <Pressable accessibilityRole="button" onPress={onCheckApplicationStatus} style={({ pressed }) => [styles.forgotButton, pressed && styles.pressed]}><Text style={styles.forgotText}>Check application status</Text></Pressable> : null}
            <Pressable accessibilityRole="button" onPress={() => onCreateAccount?.(identity.trim())} style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
              <Text style={styles.secondaryButtonText}>Create Account</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={recoverPassword} style={({ pressed }) => [styles.forgotButton, pressed && styles.pressed]}>
              <Text style={styles.forgotText}>Forgot Password?</Text>
            </Pressable>
          </View>

          <View style={styles.emergencySection}>
            <View style={styles.divider} />
            <Text style={styles.emergencyIntro}>Emergency help is available without logging in.</Text>
            <View style={styles.hotlineCard}>
              <View style={styles.hotlineDetails}>
                <Text style={styles.phoneIcon} accessibilityElementsHidden>☎</Text>
                <View style={styles.hotlineCopy}>
                  <Text style={styles.hotlineTitle}>Emergency Assistance</Text>
                  <Text style={styles.hotlineNumber}>Verified Philippine Government National Emergency Hotline</Text>
                </View>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Call Emergency Services. Opens the phone dialer with 911." onPress={openEmergencyDialer} style={({ pressed }) => [styles.callButton, pressed && styles.callButtonPressed]}>
                <Text style={styles.callButtonText}>Call Emergency Services</Text>
              </Pressable>
            </View>
            <Text style={styles.dialerNote}>Tapping opens your phone dialer.</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <Modal transparent visible={recoveryOpen} animationType="fade" onRequestClose={() => setRecoveryOpen(false)}>
        <View style={styles.modalBackdrop}><View style={styles.recoveryCard}>
          <Text style={styles.recoveryTitle}>Recover password</Text>
          <Text style={styles.recoveryCopy}>Verify your registered identity to set a new password.</Text>
          {[['email','Registered email','email-address'],['birthdate','Birthdate (YYYY-MM-DD)','default'],['idNumber','ID number','default'],['newPassword','New password (8+ characters)','default']].map(([key,label,keyboardType])=><TextInput key={key} accessibilityLabel={label} placeholder={label} placeholderTextColor={COLORS.muted} value={recovery[key]} onChangeText={(value)=>setRecovery((current)=>({...current,[key]:value}))} autoCapitalize="none" keyboardType={keyboardType} secureTextEntry={key==='newPassword'} style={styles.recoveryInput} />)}
          {recoveryError ? <Text accessibilityRole="alert" style={styles.errorText}>{recoveryError}</Text> : null}
          <View style={styles.recoveryActions}><Pressable disabled={recoveryBusy} onPress={()=>setRecoveryOpen(false)} style={styles.recoveryCancel}><Text style={styles.recoveryCancelText}>Cancel</Text></Pressable><Pressable disabled={recoveryBusy} onPress={submitRecovery} style={styles.recoverySubmit}>{recoveryBusy?<ActivityIndicator color={COLORS.white}/>:<Text style={styles.recoverySubmitText}>Verify &amp; reset</Text>}</Pressable></View>
        </View></View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0 },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 10, paddingBottom: 14, justifyContent: 'space-evenly' },
  branding: { alignItems: 'center', marginBottom: 16 },
  logoTile: { width: 56, height: 56, borderRadius: 13, backgroundColor: COLORS.sage, alignItems: 'center', justifyContent: 'center', marginBottom: 5 },
  buildingIcon: { color: COLORS.primary, fontSize: 38, lineHeight: 44, transform: [{ rotate: '180deg' }] },
  buildingBase: { position: 'absolute', width: 28, height: 2, borderRadius: 1, bottom: 17, backgroundColor: COLORS.primary },
  appName: { color: COLORS.primary, fontSize: 26, fontWeight: '700', lineHeight: 31 },
  tagline: { color: COLORS.muted, fontSize: 14, marginTop: 1 },
  location: { color: COLORS.primary, fontSize: 12, marginTop: 3, fontWeight: '600' },
  card: { backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 16 },
  welcome: { color: COLORS.text, fontSize: 22, lineHeight: 27, fontWeight: '700' },
  subtitle: { color: COLORS.muted, fontSize: 13, lineHeight: 18, marginTop: 3, marginBottom: 12 },
  roleGroup: { marginBottom: 10 },
  roleOptions: { flexDirection: 'row', gap: 8 },
  roleOption: { ...BUTTON_CONTAINER, flex: 1, minHeight: 36, borderWidth: 1, borderColor: COLORS.border, borderRadius: 9, backgroundColor: COLORS.white, paddingHorizontal: 8 },
  roleOptionSelected: { borderColor: COLORS.primary, backgroundColor: COLORS.sage },
  roleOptionText: { ...BUTTON_LABEL, color: COLORS.muted, fontSize: 13, fontWeight: '600' },
  roleOptionTextSelected: { color: COLORS.primary, fontWeight: '700' },
  fieldGroup: { marginBottom: 10 },
  label: { color: COLORS.text, fontSize: 12, fontWeight: '600', marginBottom: 4 },
  input: { height: 44, borderWidth: 1, borderColor: COLORS.border, borderRadius: 9, paddingHorizontal: 12, color: COLORS.text, fontSize: 14, backgroundColor: COLORS.white },
  inputFocused: { borderColor: COLORS.primary, borderWidth: 2 },
  inputError: { borderColor: COLORS.danger },
  passwordWrap: { height: 44, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: COLORS.border, borderRadius: 9, backgroundColor: COLORS.white },
  passwordInput: { flex: 1, height: '100%', paddingHorizontal: 13, color: COLORS.text, fontSize: 15 },
  eyeButton: { minWidth: 54, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 8, marginRight: 2 },
  eyeLabel: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },
  errorText: { color: COLORS.danger, fontSize: 12, lineHeight: 17, marginTop: 5 },
  primaryButton: { ...BUTTON_CONTAINER, height: 44, borderRadius: 9, backgroundColor: COLORS.primary, marginTop: 1 },
  primaryButtonText: { ...BUTTON_LABEL, color: COLORS.white, fontSize: 15, fontWeight: '700' },
  secondaryButton: { ...BUTTON_CONTAINER, height: 42, borderRadius: 9, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, marginTop: 6 },
  secondaryButtonText: { ...BUTTON_LABEL, color: COLORS.primary, fontSize: 15, fontWeight: '700' },
  forgotButton: { ...BUTTON_CONTAINER, alignSelf: 'center', minHeight: 34, paddingHorizontal: 12, marginTop: 0 },
  forgotText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
  emergencySection: { marginTop: 14 },
  divider: { height: 1, backgroundColor: COLORS.border, marginBottom: 8 },
  emergencyIntro: { color: COLORS.muted, fontSize: 11, lineHeight: 15, textAlign: 'center', marginBottom: 7 },
  hotlineCard: { width: '100%', alignSelf: 'stretch', backgroundColor: '#F5E8E4', borderRadius: 11, borderWidth: 1, borderColor: '#E7C9C2', padding: 10 },
  hotlineDetails: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 9 },
  phoneIcon: { color: COLORS.danger, fontSize: 22, width: 28, textAlign: 'center' },
  hotlineCopy: { flex: 1, minWidth: 0 },
  hotlineTitle: { color: COLORS.danger, fontSize: 13, fontWeight: '700' },
  hotlineNumber: { color: COLORS.text, fontSize: 11, lineHeight: 15, fontWeight: '600', marginTop: 2 },
  callButton: { ...BUTTON_CONTAINER, width: '100%', minHeight: 38, borderRadius: 8, backgroundColor: COLORS.danger, paddingHorizontal: 10, marginTop: 8 },
  callButtonPressed: { opacity: 0.84 },
  callButtonText: { ...BUTTON_LABEL, color: COLORS.white, fontSize: 12, fontWeight: '700' },
  dialerNote: { color: COLORS.muted, fontSize: 10, lineHeight: 13, textAlign: 'center', alignSelf: 'center', marginTop: 3, paddingHorizontal: 8 },
  pressed: { opacity: 0.82 },
  disabledButton: { opacity: 0.72 },
  resubmitButton: { ...BUTTON_CONTAINER, minHeight: 44, marginTop: 8, paddingHorizontal: 8 },
  resubmitText: { color: COLORS.danger, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(20,32,26,0.48)' },
  recoveryCard: { width: '100%', maxWidth: 500, alignSelf: 'center', backgroundColor: COLORS.white, borderRadius: 16, padding: 20 },
  recoveryTitle: { color: COLORS.text, fontSize: 21, fontWeight: '700' },
  recoveryCopy: { color: COLORS.muted, fontSize: 13, lineHeight: 19, marginTop: 5, marginBottom: 14 },
  recoveryInput: { height: 48, borderWidth: 1, borderColor: COLORS.border, borderRadius: 9, paddingHorizontal: 12, color: COLORS.text, marginBottom: 9 },
  recoveryActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 9, marginTop: 12 },
  recoveryCancel: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderWidth: 1, borderColor: COLORS.border, borderRadius: 9 },
  recoveryCancelText: { color: COLORS.text, fontWeight: '600' },
  recoverySubmit: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, borderRadius: 9, backgroundColor: COLORS.primary },
  recoverySubmitText: { color: COLORS.white, fontWeight: '700' },
});