import { useRef, useState } from 'react';
import {
  Alert,
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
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

export default function LoginScreen({ onLogin }) {
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');
  const [selectedRole, setSelectedRole] = useState('resident');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [loginError, setLoginError] = useState('');
  const [focusedField, setFocusedField] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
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
    } finally {
      submittingRef.current = false;
      setIsLoading(false);
    }
  };

  const showUnavailable = (feature) => Alert.alert(feature, 'This feature is not available yet.');
  const openEmergencyDialer = async () => {
    try {
      await Linking.openURL('tel:911');
    } catch {
      Alert.alert('Unable to open dialer', 'Please dial 911 from your phone for police, fire, or medical emergencies.');
    }
  };
  const updateIdentity = (value) => {
    setIdentity(value);
    setLoginError('');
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
            <Text style={styles.subtitle}>Demo mode · Enter any email and password.</Text>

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
                accessibilityHint={errors.identity || 'Enter any email address'}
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
            <Pressable accessibilityRole="button" onPress={() => showUnavailable('Create Account')} style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
              <Text style={styles.secondaryButtonText}>Create Account</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => showUnavailable('Forgot Password')} style={({ pressed }) => [styles.forgotButton, pressed && styles.pressed]}>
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
                  <Text style={styles.hotlineNumber}>911 – Police, Fire, and Medical Emergencies</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0 },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 18, paddingBottom: 26 },
  branding: { alignItems: 'center', marginBottom: 23 },
  logoTile: { width: 72, height: 72, borderRadius: 16, backgroundColor: COLORS.sage, alignItems: 'center', justifyContent: 'center', marginBottom: 11 },
  buildingIcon: { color: COLORS.primary, fontSize: 38, lineHeight: 44, transform: [{ rotate: '180deg' }] },
  buildingBase: { position: 'absolute', width: 28, height: 2, borderRadius: 1, bottom: 17, backgroundColor: COLORS.primary },
  appName: { color: COLORS.primary, fontSize: 28, fontWeight: '700', lineHeight: 34 },
  tagline: { color: COLORS.muted, fontSize: 15, marginTop: 3 },
  location: { color: COLORS.primary, fontSize: 13, marginTop: 8, fontWeight: '600' },
  card: { backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 20 },
  welcome: { color: COLORS.text, fontSize: 24, lineHeight: 30, fontWeight: '700' },
  subtitle: { color: COLORS.muted, fontSize: 14, lineHeight: 20, marginTop: 4, marginBottom: 20 },
  roleGroup: { marginBottom: 16 },
  roleOptions: { flexDirection: 'row', gap: 10 },
  roleOption: { ...BUTTON_CONTAINER, flex: 1, minHeight: 42, borderWidth: 1, borderColor: COLORS.border, borderRadius: 9, backgroundColor: COLORS.white, paddingHorizontal: 8 },
  roleOptionSelected: { borderColor: COLORS.primary, backgroundColor: COLORS.sage },
  roleOptionText: { ...BUTTON_LABEL, color: COLORS.muted, fontSize: 13, fontWeight: '600' },
  roleOptionTextSelected: { color: COLORS.primary, fontWeight: '700' },
  fieldGroup: { marginBottom: 15 },
  label: { color: COLORS.text, fontSize: 13, fontWeight: '600', marginBottom: 7 },
  input: { height: 50, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 13, color: COLORS.text, fontSize: 15, backgroundColor: COLORS.white },
  inputFocused: { borderColor: COLORS.primary, borderWidth: 2 },
  inputError: { borderColor: COLORS.danger },
  passwordWrap: { height: 50, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, backgroundColor: COLORS.white },
  passwordInput: { flex: 1, height: '100%', paddingHorizontal: 13, color: COLORS.text, fontSize: 15 },
  eyeButton: { minWidth: 58, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 8, marginRight: 2 },
  eyeLabel: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },
  errorText: { color: COLORS.danger, fontSize: 12, lineHeight: 17, marginTop: 5 },
  primaryButton: { ...BUTTON_CONTAINER, height: 50, borderRadius: 10, backgroundColor: COLORS.primary, marginTop: 3 },
  primaryButtonText: { ...BUTTON_LABEL, color: COLORS.white, fontSize: 15, fontWeight: '700' },
  secondaryButton: { ...BUTTON_CONTAINER, height: 50, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, marginTop: 10 },
  secondaryButtonText: { ...BUTTON_LABEL, color: COLORS.primary, fontSize: 15, fontWeight: '700' },
  forgotButton: { ...BUTTON_CONTAINER, alignSelf: 'center', minHeight: 44, paddingHorizontal: 12, marginTop: 4 },
  forgotText: { color: COLORS.primary, fontSize: 14, fontWeight: '700' },
  emergencySection: { marginTop: 2 },
  divider: { height: 1, backgroundColor: COLORS.border, marginBottom: 15 },
  emergencyIntro: { color: COLORS.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginBottom: 12 },
  hotlineCard: { width: '100%', alignSelf: 'stretch', backgroundColor: '#F5E8E4', borderRadius: 14, borderWidth: 1, borderColor: '#E7C9C2', borderLeftWidth: 4, borderLeftColor: COLORS.danger, padding: 14 },
  hotlineDetails: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 9 },
  phoneIcon: { color: COLORS.danger, fontSize: 25, width: 32, textAlign: 'center' },
  hotlineCopy: { flex: 1, minWidth: 0 },
  hotlineTitle: { color: COLORS.danger, fontSize: 15, fontWeight: '700' },
  hotlineNumber: { color: COLORS.text, fontSize: 13, lineHeight: 18, fontWeight: '600', marginTop: 3 },
  callButton: { ...BUTTON_CONTAINER, width: '100%', minHeight: 46, borderRadius: 9, backgroundColor: COLORS.danger, paddingHorizontal: 10, marginTop: 13 },
  callButtonPressed: { opacity: 0.84 },
  callButtonText: { ...BUTTON_LABEL, color: COLORS.white, fontSize: 14, fontWeight: '700' },
  dialerNote: { color: COLORS.muted, fontSize: 11, lineHeight: 16, textAlign: 'center', alignSelf: 'center', marginTop: 7, paddingHorizontal: 8 },
  pressed: { opacity: 0.82 },
  disabledButton: { opacity: 0.72 },
});
