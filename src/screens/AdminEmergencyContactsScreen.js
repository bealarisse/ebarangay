import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { createAdminEmergencyContact, listAdminEmergencyContacts, updateAdminEmergencyContact, verifyAdminEmergencyContact } from '../services/authApi';

import { showAlert } from '../utils/dialogs';
const C = { bg: '#F7F5EC', white: '#FFFFFF', primary: '#244C3B', text: '#303A35', muted: '#5F6A63', border: '#D8DED5', sage: '#DCE8DE', red: '#8A3B32' };
const CATEGORIES = ['Barangay Office', 'Police', 'Fire', 'Health / Medical', 'Other'];
const EMPTY_FORM = { category: 'Barangay Office', name: '', phone: '', description: '', address: '', hours: '', source: '', sourceUrl: '' };

function validPhone(value) {
  const digits = value.replace(/\D/g, '');
  return /^\+?[0-9][0-9\s().-]{5,24}$/.test(value.trim()) && digits.length >= 7 && digits.length <= 15;
}

function ActionButton({ label, onPress, secondary = false, danger = false, disabled = false }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button, secondary && styles.secondaryButton, danger && styles.dangerButton, disabled && styles.disabled]}><Text style={[styles.buttonText, secondary && styles.secondaryText, danger && styles.dangerText]}>{label}</Text></Pressable>;
}

export default function AdminEmergencyContactsScreen({ token }) {
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const result = await listAdminEmergencyContacts(token);
      setContacts(Array.isArray(result.contacts) ? result.contacts : []);
    } catch (error) {
      setLoadError(error.message || 'Unable to load emergency contacts.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    listAdminEmergencyContacts(token).then((result) => {
      if (active) setContacts(Array.isArray(result.contacts) ? result.contacts : []);
    }).catch((error) => {
      if (active) setLoadError(error.message || 'Unable to load emergency contacts.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const openCreate = () => { setEditingId(null); setForm(EMPTY_FORM); setFormError(''); setFormOpen(true); };
  const openEdit = (contact) => {
    setEditingId(contact.id);
    setForm({ category: contact.category, name: contact.name, phone: contact.phone, description: contact.description || '', address: contact.address || '', hours: contact.hours || '', source: contact.source || '', sourceUrl: contact.sourceUrl || '' });
    setFormError('');
    setFormOpen(true);
  };
  const updateField = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const save = async () => {
    if (!form.name.trim() || !validPhone(form.phone) || !form.source.trim()) {
      setFormError('Enter a contact name, a valid phone number with 7 to 15 digits, and its source.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const result = editingId
        ? await updateAdminEmergencyContact(token, editingId, { ...form, name: form.name.trim(), phone: form.phone.trim() })
        : await createAdminEmergencyContact(token, { ...form, name: form.name.trim(), phone: form.phone.trim() });
      setContacts((current) => editingId
        ? current.map((contact) => contact.id === editingId ? result.contact : contact)
        : [result.contact, ...current]);
      setFormOpen(false);
    } catch (error) {
      setFormError(error.message || 'Unable to save emergency contact.');
    } finally {
      setSaving(false);
    }
  };

  const verify = (contact) => showAlert(
    'Verify this contact?',
    'Only verify after confirming the number and details with the responsible office. Editing any contact detail will require verification again.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'I confirmed these details', onPress: async () => {
        try {
          const result = await verifyAdminEmergencyContact(token, contact.id);
          setContacts((current) => current.map((item) => item.id === contact.id ? result.contact : item));
        } catch (error) { showAlert('Unable to verify contact', error.message || 'Please try again.'); }
      } },
    ],
  );

  const setActive = (contact, active) => showAlert(
    active ? 'Reactivate contact?' : 'Deactivate contact?',
    active ? 'This contact will be available to residents if it is verified.' : 'This contact will no longer appear to residents.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: active ? 'Reactivate' : 'Deactivate', style: active ? 'default' : 'destructive', onPress: async () => {
        try {
          const result = await updateAdminEmergencyContact(token, contact.id, { active });
          setContacts((current) => current.map((item) => item.id === contact.id ? result.contact : item));
        } catch (error) { showAlert('Unable to update contact', error.message || 'Please try again.'); }
      } },
    ],
  );

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={C.bg} />
      <View style={styles.header}>
        <View style={styles.headerCopy}><Text style={styles.title}>Emergency contacts</Text><Text style={styles.subtitle}>Manage verified local contact information</Text></View>
        <ActionButton label="Refresh" secondary onPress={refresh} disabled={loading} />
      </View>
      <View style={styles.toolbar}><Text style={styles.sectionTitle}>Contact directory</Text><ActionButton label="+ Add contact" onPress={openCreate} /></View>
      <Text style={styles.guidance}>New and edited contacts stay hidden from residents until an administrator confirms the details and marks them verified.</Text>
      <ScrollView contentContainerStyle={styles.list}>
        {loading ? <View style={styles.state}><ActivityIndicator color={C.primary} /><Text style={styles.stateText}>Loading emergency contacts…</Text></View>
          : loadError ? <View style={styles.state}><Text style={styles.stateTitle}>Unable to load contacts</Text><Text style={styles.stateText}>{loadError}</Text><ActionButton label="Retry" onPress={refresh} /></View>
            : contacts.length === 0 ? <View style={styles.state}><Text style={styles.stateTitle}>No local contacts added</Text><Text style={styles.stateText}>Add contact details confirmed with the responsible local office. The verified 911 hotline remains available to residents.</Text></View>
              : contacts.map((contact) => (
                <View key={contact.id} style={[styles.card, !contact.active && styles.inactiveCard]}>
                  <View style={styles.cardHeading}><View style={styles.cardCopy}><Text style={styles.category}>{contact.category}</Text><Text style={styles.contactName}>{contact.name}</Text></View><Text style={[styles.badge, contact.active && contact.verified ? styles.verifiedBadge : styles.pendingBadge]}>{!contact.active ? 'Inactive' : contact.verified ? 'Verified' : 'Unverified'}</Text></View>
                  <Text style={styles.phone}>{contact.phone}</Text>
                  {contact.description ? <Text style={styles.detail}>{contact.description}</Text> : null}
                  {contact.address ? <Text style={styles.detail}>Address: {contact.address}</Text> : null}
                  {contact.hours ? <Text style={styles.detail}>Hours: {contact.hours}</Text> : null}
                  {contact.source ? <Text style={styles.detail}>Source: {contact.source}{contact.sourceUrl ? ` (${contact.sourceUrl})` : ''}</Text> : <Text style={styles.detail}>Source: Not recorded</Text>}
                  {contact.verifiedAt ? <Text style={styles.verifiedAt}>Last verified {new Date(contact.verifiedAt).toLocaleDateString()}</Text> : null}
                  {contact.updatedAt ? <Text style={styles.verifiedAt}>Last updated {new Date(contact.updatedAt).toLocaleString()}</Text> : null}
                  <View style={styles.actions}>
                    <ActionButton label="Edit" secondary onPress={() => openEdit(contact)} />
                    {contact.active && !contact.verified ? <ActionButton label="Verify" onPress={() => verify(contact)} /> : null}
                    <ActionButton label={contact.active ? 'Deactivate' : 'Reactivate'} secondary danger={contact.active} onPress={() => setActive(contact, !contact.active)} />
                  </View>
                </View>
              ))}
      </ScrollView>

      <Modal visible={formOpen} animationType="slide" onRequestClose={() => setFormOpen(false)}>
        <View style={styles.modalScreen}>
          <View style={styles.modalHeader}><Pressable accessibilityRole="button" onPress={() => setFormOpen(false)}><Text style={styles.cancel}>Cancel</Text></Pressable><Text style={styles.modalTitle}>{editingId ? 'Edit contact' : 'Add contact'}</Text><View style={styles.headerSpacer} /></View>
          <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            <Text style={styles.formLabel}>Category</Text>
            <View style={styles.categories}>{CATEGORIES.map((category) => <Pressable key={category} accessibilityRole="button" accessibilityState={{ selected: form.category === category }} onPress={() => updateField('category', category)} style={[styles.categoryOption, form.category === category && styles.categoryOptionSelected]}><Text style={[styles.categoryOptionText, form.category === category && styles.categoryOptionTextSelected]}>{category}</Text></Pressable>)}</View>
            <Text style={styles.formLabel}>Contact name *</Text><TextInput value={form.name} onChangeText={(value) => updateField('name', value)} maxLength={120} placeholder="Name of office or service" style={styles.input} />
            <Text style={styles.formLabel}>Phone number *</Text><TextInput value={form.phone} onChangeText={(value) => updateField('phone', value)} maxLength={25} keyboardType="phone-pad" placeholder="Enter a verified number" style={styles.input} />
            <Text style={styles.formLabel}>Description</Text><TextInput value={form.description} onChangeText={(value) => updateField('description', value)} maxLength={500} multiline placeholder="Services or relevant details" style={[styles.input, styles.multiline]} />
            <Text style={styles.formLabel}>Address</Text><TextInput value={form.address} onChangeText={(value) => updateField('address', value)} maxLength={250} placeholder="Office or service location" style={styles.input} />
            <Text style={styles.formLabel}>Source *</Text><TextInput value={form.source} onChangeText={(value) => updateField('source', value)} maxLength={500} placeholder="Government office or public directory" style={styles.input} />
            <Text style={styles.formLabel}>Source URL (optional)</Text><TextInput value={form.sourceUrl} onChangeText={(value) => updateField('sourceUrl', value)} maxLength={500} autoCapitalize="none" keyboardType="url" placeholder="https://..." style={styles.input} />
            <Text style={styles.formLabel}>Hours</Text><TextInput value={form.hours} onChangeText={(value) => updateField('hours', value)} maxLength={120} placeholder="Operating hours, if confirmed" style={styles.input} />
            {formError ? <Text accessibilityRole="alert" style={styles.formError}>{formError}</Text> : null}
            <Text style={styles.formHint}>Saving new or changed details clears verification. Confirm them with the responsible office before marking the contact verified.</Text>
            <ActionButton label={saving ? 'Saving…' : 'Save contact'} onPress={save} disabled={saving} />
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg }, header: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border }, headerCopy: { flex: 1 }, title: { color: C.primary, fontSize: 19, fontWeight: '700' }, subtitle: { color: C.muted, fontSize: 11, marginTop: 3 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 16, paddingTop: 15 }, sectionTitle: { color: C.text, fontSize: 16, fontWeight: '700' }, guidance: { color: C.muted, fontSize: 12, lineHeight: 18, paddingHorizontal: 16, paddingTop: 8 }, list: { padding: 14, paddingBottom: 28, gap: 10 }, card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 14 }, inactiveCard: { opacity: 0.72 }, cardHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 }, cardCopy: { flex: 1 }, category: { color: C.primary, fontSize: 10, fontWeight: '700', textTransform: 'uppercase' }, contactName: { color: C.text, fontSize: 15, fontWeight: '700', marginTop: 4 }, badge: { overflow: 'hidden', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 5, fontSize: 10, fontWeight: '700' }, verifiedBadge: { color: C.primary, backgroundColor: C.sage }, pendingBadge: { color: C.muted, backgroundColor: '#E9ECE8' }, phone: { color: C.primary, fontSize: 17, fontWeight: '700', marginTop: 8 }, detail: { color: C.muted, fontSize: 12, lineHeight: 18, marginTop: 4 }, verifiedAt: { color: C.muted, fontSize: 10, marginTop: 8 }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 12 },
  button: { minHeight: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primary, borderWidth: 1, borderColor: C.primary, paddingHorizontal: 11 }, buttonText: { color: C.white, fontSize: 11, fontWeight: '700' }, secondaryButton: { backgroundColor: C.white, borderColor: C.border }, secondaryText: { color: C.primary }, dangerButton: { borderColor: '#D9B5AE' }, dangerText: { color: C.red }, disabled: { opacity: 0.55 }, state: { alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.border, padding: 24, gap: 8 }, stateTitle: { color: C.text, fontSize: 15, fontWeight: '700', textAlign: 'center' }, stateText: { color: C.muted, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  modalScreen: { flex: 1, backgroundColor: C.bg }, modalHeader: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border }, cancel: { color: C.primary, fontSize: 14 }, modalTitle: { color: C.text, fontSize: 16, fontWeight: '700' }, headerSpacer: { width: 42 }, form: { padding: 18, paddingBottom: 35 }, formLabel: { color: C.text, fontSize: 13, fontWeight: '700', marginTop: 14, marginBottom: 6 }, categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, categoryOption: { borderWidth: 1, borderColor: C.border, backgroundColor: C.white, paddingHorizontal: 10, paddingVertical: 8 }, categoryOptionSelected: { borderColor: C.primary, backgroundColor: C.sage }, categoryOptionText: { color: C.text, fontSize: 11 }, categoryOptionTextSelected: { color: C.primary, fontWeight: '700' }, input: { minHeight: 44, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, color: C.text, paddingHorizontal: 11, paddingVertical: 9 }, multiline: { minHeight: 76, textAlignVertical: 'top' }, formError: { color: C.red, fontSize: 12, marginTop: 10 }, formHint: { color: C.muted, fontSize: 12, lineHeight: 18, marginVertical: 14 },
});