import { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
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

const C = {
  background: '#F7F5EC',
  white: '#FFFFFF',
  primary: '#244C3B',
  text: '#303A35',
  muted: '#5F6A63',
  border: '#D8DED5',
  sage: '#DCE8DE',
  gold: '#B69A5A',
};

export default function AdminLoginScreen({ onBack, onPreviewDashboard }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const signIn = () => {
    Alert.alert('Admin sign-in unavailable', 'Admin credentials cannot be verified because authentication is not connected. You can open the dashboard preview to inspect the frontend.');
  };

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.background} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Pressable accessibilityRole="button" onPress={onBack} style={styles.backButton}>
            <Text style={styles.backText}>‹ Resident sign in</Text>
          </Pressable>

          <View style={styles.brand}>
            <View style={styles.mark}><Text style={styles.markText}>A</Text></View>
            <Text style={styles.appName}>e-Barangay</Text>
            <Text style={styles.location}>Indang, Cavite</Text>
          </View>

          <View style={styles.previewNotice}>
            <Text style={styles.noticeTitle}>Admin interface preview</Text>
            <Text style={styles.noticeText}>This frontend does not authenticate users or protect admin access. Do not enter real credentials.</Text>
          </View>

          <View style={styles.formCard}>
            <Text style={styles.title}>Administrator sign in</Text>
            <Text style={styles.subtitle}>For authorized barangay personnel</Text>

            <Text style={styles.label}>Admin email</Text>
            <TextInput
              accessibilityLabel="Admin email"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              onChangeText={setEmail}
              placeholder="Enter admin email"
              placeholderTextColor={C.muted}
              style={styles.input}
              value={email}
            />

            <Text style={[styles.label, styles.passwordLabel]}>Password</Text>
            <TextInput
              accessibilityLabel="Admin password"
              onChangeText={setPassword}
              placeholder="Enter password"
              placeholderTextColor={C.muted}
              secureTextEntry
              style={styles.input}
              value={password}
            />

            <Pressable accessibilityRole="button" onPress={signIn} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>Sign in unavailable</Text>
            </Pressable>
          </View>

          <Pressable accessibilityRole="button" onPress={onPreviewDashboard} style={styles.previewButton}>
            <Text style={styles.previewButtonText}>Open Admin Dashboard Preview</Text>
          </Pressable>
          <Text style={styles.footer}>Dashboard access is a local preview only. Role verification must be connected before production use.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 18, paddingBottom: 28 },
  backButton: { ...BUTTON_CONTAINER, minHeight: 44, alignSelf: 'flex-start', paddingRight: 12 },
  backText: { color: C.primary, fontSize: 14, fontWeight: '600' },
  brand: { alignItems: 'center', marginTop: 20, marginBottom: 23 },
  mark: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center', backgroundColor: C.sage, borderBottomWidth: 3, borderBottomColor: C.gold },
  markText: { color: C.primary, fontSize: 26, fontWeight: '700' },
  appName: { color: C.primary, fontSize: 26, fontWeight: '700', marginTop: 9 },
  location: { color: C.muted, fontSize: 13, marginTop: 3 },
  previewNotice: { backgroundColor: '#F2EBD8', borderLeftWidth: 4, borderLeftColor: C.gold, padding: 13, marginBottom: 14 },
  noticeTitle: { color: C.text, fontSize: 13, fontWeight: '700' },
  noticeText: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  formCard: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 20 },
  title: { color: C.text, fontSize: 22, fontWeight: '700' },
  subtitle: { color: C.muted, fontSize: 13, marginTop: 5, marginBottom: 21 },
  label: { color: C.text, fontSize: 13, fontWeight: '600', marginBottom: 7 },
  passwordLabel: { marginTop: 17 },
  input: { minHeight: 50, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 12, color: C.text, fontSize: 15 },
  primaryButton: { ...BUTTON_CONTAINER, minHeight: 50, backgroundColor: C.primary, marginTop: 22 },
  primaryButtonText: { ...BUTTON_LABEL, color: C.white, fontSize: 14, fontWeight: '700' },
  previewButton: { ...BUTTON_CONTAINER, minHeight: 50, borderWidth: 1, borderColor: C.primary, backgroundColor: C.sage, marginTop: 14, paddingHorizontal: 12 },
  previewButtonText: { ...BUTTON_LABEL, color: C.primary, fontSize: 14, fontWeight: '700' },
  footer: { color: C.muted, fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 14 },
});
