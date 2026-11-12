import { useState } from 'react';
import {
  Alert,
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
  background: '#F7F5EC',
  white: '#FFFFFF',
  blue: '#244C3B',
  navy: '#303A35',
  muted: '#5F6A63',
  teal: '#244C3B',
  border: '#D8DED5',
  iconBackground: '#DCE8DE',
  gold: '#B69A5A',
  emergency: '#DCE8DE',
  red: '#244C3B',
};

function PlaceholderLink({ children, onPress, style }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={style}>
      {children}
    </Pressable>
  );
}

export default function LoginScreen({ onLogin, onAdminPortal }) {
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleLogin = () => {
    if (!identity.trim() || !password) {
      Alert.alert('Missing information', 'Enter your mobile number or email and password.');
      return;
    }
    // TODO: Connect to backend authentication API
    onLogin?.();
  };

  const comingSoon = (feature) => Alert.alert(feature, 'This feature will be available soon.');

  return (
    <View style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.branding}>
            <View style={styles.logoTile}>
              <Text style={styles.buildingIcon}>♜</Text>
              <View style={styles.buildingBase} />
            </View>
            <Text style={styles.appName}>e-Barangay</Text>
            <Text style={styles.tagline}>Your Community, Connected</Text>
            <Text style={styles.location}>Indang, Cavite</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.welcome}>Welcome back!</Text>
            <Text style={styles.subtitle}>Log in to your community services.</Text>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Mobile Number/Email</Text>
              <TextInput
                accessibilityLabel="Mobile Number or Email"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                onChangeText={setIdentity}
                placeholder="Enter mobile number or email"
                placeholderTextColor={COLORS.muted}
                returnKeyType="next"
                style={styles.input}
                value={identity}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Password</Text>
              <View style={styles.passwordWrap}>
                <TextInput
                  accessibilityLabel="Password"
                  onChangeText={setPassword}
                  placeholder="Enter your password"
                  placeholderTextColor={COLORS.muted}
                  returnKeyType="done"
                  secureTextEntry={!showPassword}
                  style={[styles.input, styles.passwordInput]}
                  value={password}
                />
                <Pressable
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  accessibilityRole="button"
                  onPress={() => setShowPassword((visible) => !visible)}
                  style={styles.eyeButton}
                >
                  <Text style={styles.eyeIcon}>{showPassword ? '◉' : '◎'}</Text>
                </Pressable>
              </View>
            </View>

            <Pressable accessibilityRole="button" onPress={handleLogin} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>Log In</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => comingSoon('Create Account') /* TODO: Navigate to Create Account screen */}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Create Account</Text>
            </Pressable>
          </View>

          <Pressable accessibilityRole="button" onPress={onLogin} style={styles.previewButton}>
            <Text style={styles.previewText}>Preview dashboard</Text>
          </Pressable>

          <PlaceholderLink
            onPress={() => comingSoon('Forgot Password') /* TODO: Connect to Forgot Password flow */}
            style={styles.forgotButton}
          >
            <Text style={styles.forgotText}>Forgot Password?</Text>
          </PlaceholderLink>

          <Pressable accessibilityRole="button" onPress={onAdminPortal} style={styles.adminPortalButton}>
            <Text style={styles.adminPortalText}>Administrator portal</Text>
          </Pressable>

          <View style={styles.emergencySection}>
            <View style={styles.divider} />
            <Text style={styles.emergencyIntro}>Emergency help is available without logging in.</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => Linking.openURL('tel:911')}
              style={styles.hotlineCard}
            >
              <Text style={styles.phoneIcon}>♧</Text>
              <View style={styles.hotlineCopy}>
                <Text style={styles.hotlineTitle}>Emergency Hotlines</Text>
                <Text style={styles.hotlineSubtitle}>Police, fire or medical help • Call 911</Text>
              </View>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0 },
  flex: { flex: 1 },
  scrollContent: { paddingHorizontal: 24, paddingTop: 18, paddingBottom: 22 },
  branding: { alignItems: 'center', marginBottom: 30 },
  logoTile: { width: 80, height: 80, borderRadius: 14, backgroundColor: COLORS.iconBackground, alignItems: 'center', justifyContent: 'center', marginBottom: 17 },
  buildingIcon: { color: COLORS.blue, fontSize: 40, lineHeight: 46, transform: [{ rotate: '180deg' }] },
  buildingBase: { position: 'absolute', width: 30, height: 2, borderRadius: 1, bottom: 20, backgroundColor: COLORS.blue },
  appName: { color: COLORS.blue, fontSize: 30, fontWeight: '700', lineHeight: 36 },
  tagline: { color: COLORS.muted, fontSize: 16, marginTop: 4 },
  location: { color: COLORS.teal, fontSize: 14, marginTop: 17 },
  card: { backgroundColor: COLORS.white, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, padding: 24 },
  welcome: { color: COLORS.navy, fontSize: 26, lineHeight: 32, fontWeight: '700' },
  subtitle: { color: COLORS.muted, fontSize: 16, marginTop: 7, marginBottom: 25 },
  fieldGroup: { marginBottom: 20 },
  label: { color: '#263956', fontSize: 14, fontWeight: '500', marginBottom: 8 },
  input: { height: 54, borderWidth: 1, borderColor: COLORS.border, borderRadius: 7, paddingHorizontal: 13, color: COLORS.navy, fontSize: 16, backgroundColor: COLORS.white },
  passwordWrap: { position: 'relative', justifyContent: 'center' },
  passwordInput: { paddingRight: 52 },
  eyeButton: { position: 'absolute', right: 0, top: 0, width: 48, height: 54, alignItems: 'center', justifyContent: 'center' },
  eyeIcon: { fontSize: 22, lineHeight: 26, color: COLORS.muted },
  primaryButton: { ...BUTTON_CONTAINER, height: 54, borderRadius: 7, backgroundColor: COLORS.blue, marginTop: 3 },
  primaryButtonText: { ...BUTTON_LABEL, color: COLORS.white, fontSize: 16, fontWeight: '700' },
  secondaryButton: { ...BUTTON_CONTAINER, height: 54, borderRadius: 7, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, marginTop: 12 },
  secondaryButtonText: { ...BUTTON_LABEL, color: COLORS.blue, fontSize: 16, fontWeight: '700' },
  forgotButton: { alignSelf: 'center', paddingVertical: 27 },
  forgotText: { color: COLORS.blue, fontSize: 16, fontWeight: '700' },
  adminPortalButton: { ...BUTTON_CONTAINER, alignSelf: 'center', minHeight: 44, paddingHorizontal: 12, marginBottom: 17 },
  adminPortalText: { color: COLORS.muted, fontSize: 13, fontWeight: '600', textDecorationLine: 'underline' },
  emergencySection: { marginTop: 1 },
  previewButton: { ...BUTTON_CONTAINER, alignSelf: 'center', paddingVertical: 12 },
  previewText: { color: COLORS.muted, fontSize: 13, textDecorationLine: 'underline' },
  divider: { height: 1, backgroundColor: '#E5EAF1', marginBottom: 17 },
  emergencyIntro: { color: COLORS.muted, fontSize: 14, textAlign: 'center', marginBottom: 16 },
  hotlineCard: { minHeight: 70, backgroundColor: COLORS.emergency, borderRadius: 7, borderLeftWidth: 3, borderLeftColor: COLORS.gold, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' },
  phoneIcon: { color: COLORS.red, fontSize: 25, width: 32, fontWeight: '700' },
  hotlineCopy: { flex: 1, paddingLeft: 4 },
  hotlineTitle: { color: COLORS.red, fontSize: 16, fontWeight: '700' },
  hotlineSubtitle: { color: COLORS.muted, fontSize: 14, marginTop: 3 },
  chevron: { color: COLORS.red, fontSize: 29, lineHeight: 32, paddingLeft: 8 },
});
