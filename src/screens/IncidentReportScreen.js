import { useRef, useState } from 'react';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import DateTimePicker from '@react-native-community/datetimepicker';
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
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

const COLORS = {
  background: '#F7F5EC',
  white: '#FFFFFF',
  primary: '#244C3B',
  text: '#303A35',
  muted: '#5F6A63',
  border: '#D8DED5',
  sage: '#DCE8DE',
  gold: '#B69A5A',
  alert: '#8A3B32',
  alertBackground: '#F5E8E4',
};

const CATEGORIES = ['Fire', 'Accident', 'Theft', 'Medical Emergency', 'Flood', 'Other'];
const MAX_PHOTO_SIZE = 10 * 1024 * 1024;

function formatDate(value) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatTime(value) {
  const hour = value.getHours();
  const displayHour = hour % 12 || 12;
  const period = hour >= 12 ? 'PM' : 'AM';
  return `${String(displayHour).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')} ${period}`;
}

function parseDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const parsed = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return parsed.getFullYear() === Number(match[1]) && parsed.getMonth() === Number(match[2]) - 1 && parsed.getDate() === Number(match[3]) ? parsed : null;
}

function parseTime(value) {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 1 || hour > 12 || minute > 59) return null;
  const parsed = new Date();
  parsed.setHours((hour % 12) + (match[3].toUpperCase() === 'PM' ? 12 : 0), minute, 0, 0);
  return parsed;
}

function FieldLabel({ children, required }) {
  return (
    <Text style={styles.label}>
      {children}{required ? <Text style={styles.required}> *</Text> : null}
    </Text>
  );
}

function ReviewRow({ label, value }) {
  return (
    <View style={styles.reviewRow}>
      <Text style={styles.reviewLabel}>{label}</Text>
      <Text style={styles.reviewValue}>{value || 'Not provided'}</Text>
    </View>
  );
}

export default function IncidentReportScreen({ onBack }) {
  const [category, setCategory] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [location, setLocation] = useState('');
  const [locationStatus, setLocationStatus] = useState('');
  const [locationError, setLocationError] = useState('');
  const [locating, setLocating] = useState(false);
  const [directions, setDirections] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [attachmentError, setAttachmentError] = useState('');
  const [pickingImage, setPickingImage] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [errors, setErrors] = useState({});
  const scrollRef = useRef(null);
  const categoryRef = useRef(null);
  const dateTimeRef = useRef(null);
  const titleRef = useRef(null);
  const descriptionRef = useRef(null);
  const locationRef = useRef(null);
  const directionsRef = useRef(null);

  const validate = () => {
    const nextErrors = {};
    if (!category) nextErrors.category = 'Choose an incident category.';
    if (!title.trim()) nextErrors.title = 'Enter a short incident title.';
    if (!description.trim()) nextErrors.description = 'Describe what happened.';
    if (!parseDate(date.trim())) nextErrors.date = 'Choose a valid incident date.';
    if (!parseTime(time.trim())) nextErrors.time = 'Choose a valid incident time.';
    if (!location.trim()) nextErrors.location = 'Enter the incident location.';
    setErrors(nextErrors);
    return nextErrors;
  };

  const openReview = () => {
    Keyboard.dismiss();
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      const firstError = validationErrors.category ? categoryRef.current
        : validationErrors.title ? titleRef.current
          : validationErrors.description ? descriptionRef.current
            : validationErrors.date || validationErrors.time ? dateTimeRef.current
              : validationErrors.location ? locationRef.current : null;
      requestAnimationFrame(() => {
        firstError?.measureLayout?.(
          scrollRef.current,
          (_x, y) => scrollRef.current?.scrollTo({ y: Math.max(0, y - 18), animated: true }),
          () => scrollRef.current?.scrollTo({ y: 0, animated: true }),
        );
      });
      return;
    }
    setConfirmed(false);
    setReviewing(true);
  };

  const detectCurrentLocation = async () => {
    if (locating) return;
    setLocating(true);
    setLocationError('');
    setLocationStatus('Requesting location permission...');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setLocationStatus('');
        setLocationError('Location permission was denied. You can still enter the address manually.');
        return;
      }

      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        setLocationStatus('');
        setLocationError('Location services appear to be turned off. Enable them or enter the address manually.');
        return;
      }

      setLocationStatus('Getting your current location...');
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude, longitude } = position.coords;
      let address = '';

      try {
        const results = await Location.reverseGeocodeAsync({ latitude, longitude });
        const result = results[0];
        if (result) {
          address = [result.name, result.street, result.district, result.city, result.region]
            .filter(Boolean)
            .filter((part, index, parts) => parts.indexOf(part) === index)
            .join(', ');
        }
      } catch {
        // Coordinates remain available when reverse geocoding is unavailable.
      }

      const detectedLocation = address || `Coordinates: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
      setLocation(detectedLocation);
      if (errors.location) setErrors((current) => ({ ...current, location: undefined }));
      setLocationStatus(address
        ? 'Location detected. You can edit this address.'
        : 'Coordinates detected; address lookup was unavailable. You can edit this field.');
    } catch (error) {
      setLocationStatus('');
      const message = error?.message?.toLowerCase() || '';
      setLocationError(message.includes('unavailable') || message.includes('provider')
        ? 'Unable to get a GPS fix. Check that location services are enabled, or enter the address manually.'
        : 'Could not detect your location. Please try again or enter the address manually.');
    } finally {
      setLocating(false);
    }
  };

  const useCurrentLocation = () => {
    if (location.trim()) {
      Alert.alert('Replace entered location?', 'Your typed address will be replaced with the detected location.', [
        { text: 'Keep address', style: 'cancel' },
        { text: 'Use detected location', onPress: detectCurrentLocation },
      ]);
      return;
    }
    detectCurrentLocation();
  };

  const attachPhoto = async () => {
    if (pickingImage) return;
    setPickingImage(true);
    setAttachmentError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        allowsMultipleSelection: false,
        quality: 0.8,
      });
      if (result.canceled) return;

      const selected = result.assets?.[0];
      if (!selected) {
        setAttachmentError('No image was selected. Please try again.');
        return;
      }

      const supportedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
      const mimeType = selected.mimeType?.toLowerCase();
      const extension = selected.fileName?.split('.').pop()?.toLowerCase()
        || selected.uri.split('?')[0].split('.').pop()?.toLowerCase();
      const supportedExtensions = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'];
      if ((mimeType && !supportedTypes.includes(mimeType)) || (!mimeType && !supportedExtensions.includes(extension))) {
        setAttachmentError('That image format is not supported. Choose a JPG, PNG, WebP, or HEIC image.');
        return;
      }
      if (selected.fileSize > MAX_PHOTO_SIZE) {
        setAttachmentError('Choose an image smaller than 10 MB.');
        return;
      }

      setAttachment({
        uri: selected.uri,
        name: selected.fileName || `Incident photo.${extension || 'image'}`,
        mimeType: mimeType || `image/${extension}`,
      });
    } catch {
      setAttachmentError('Could not open the photo library. Please try again.');
    } finally {
      setPickingImage(false);
    }
  };

  const cancelReport = () => {
    const discard = () => {
      setCategory('');
      setTitle('');
      setDescription('');
      setDate('');
      setTime('');
      setLocation('');
      setLocationStatus('');
      setLocationError('');
      setDirections('');
      setAttachment(null);
      setAttachmentError('');
      setErrors({});
      setReviewing(false);
      onBack?.();
    };
    const hasEntries = Boolean(category || title.trim() || description.trim() || date || time || location.trim() || directions.trim() || attachment);
    if (!hasEntries) {
      discard();
      return;
    }
    Alert.alert('Cancel report?', 'Your entered information will be discarded.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard report', style: 'destructive', onPress: discard },
    ]);
  };

  const update = (setter, key) => (value) => {
    setter(value);
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const inputProps = (key, setter, value, placeholder, extra = {}) => ({
    onChangeText: update(setter, key),
    placeholder,
    placeholderTextColor: COLORS.muted,
    style: [styles.input, extra.multiline && styles.multiline, errors[key] && styles.inputError],
    value,
    ...extra,
  });

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.white} />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to home" onPress={cancelReport} style={styles.backButton}>
          <Text style={styles.backArrow}>{'\u2039'}</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>{confirmed ? 'Report confirmation' : reviewing ? 'Review report' : 'Report an incident'}</Text>
          <Text style={styles.headerSubtitle}>Indang, Cavite</Text>
        </View>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.previewNotice}>
            <Text style={styles.previewNoticeTitle}>Frontend preview only</Text>
            <Text style={styles.previewNoticeText}>This form does not send a report to barangay officials or emergency responders.</Text>
          </View>

          <View style={styles.emergencyNotice}>
            <Text style={styles.emergencyMark}>!</Text>
            <View style={styles.emergencyCopy}>
              <Text style={styles.emergencyTitle}>Immediate danger?</Text>
              <Text style={styles.emergencyText}>Call 911 for urgent emergencies. Do not wait for an online report.</Text>
            </View>
          </View>

          {reviewing ? confirmed ? (
            <>
              <Text style={styles.sectionTitle}>Report not submitted</Text>
              <Text style={styles.sectionHint}>Your details have been reviewed. This frontend preview has not sent your report to anyone.</Text>
              <View style={styles.notSubmittedNotice}>
                <Text style={styles.notSubmittedText}>No report has been submitted. You can still edit the details or leave this screen.</Text>
              </View>
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" onPress={() => { setConfirmed(false); setReviewing(false); }} style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonText}>Edit Report</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={onBack} style={styles.primaryButton}>
                  <Text style={styles.primaryButtonText}>Done</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.sectionTitle}>Incident Details</Text>
              <Text style={styles.sectionHint}>Check the information before confirming.</Text>
              <View style={styles.reviewCard}>
                <ReviewRow label="Incident Category" value={category} />
                <ReviewRow label="Incident Title" value={title.trim()} />
                <ReviewRow label="Detailed Description" value={description.trim()} />
                <ReviewRow label="Date and Time" value={`${date.trim()} · ${time.trim()}`} />
                <ReviewRow label="Incident Location" value={location.trim()} />
                <ReviewRow label="Additional Directions" value={directions.trim()} />
                {attachment ? <ReviewRow label="Photo Attachment" value={attachment.name} /> : null}
              </View>
              {attachment ? <Image source={{ uri: attachment.uri }} style={styles.reviewImage} accessibilityLabel="Selected incident photo preview" /> : null}
              <View style={styles.notSubmittedNotice}>
                <Text style={styles.notSubmittedText}>This report has not been submitted. No information has been sent.</Text>
              </View>
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" onPress={() => setReviewing(false)} style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonText}>Edit Report</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => setConfirmed(true)} style={styles.primaryButton}>
                  <Text style={styles.primaryButtonText}>Confirm Report</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.sectionTitle}>Incident details</Text>
              <Text style={styles.sectionHint}>Fields marked with * are required.</Text>

              <FieldLabel required>Incident category</FieldLabel>
              <View ref={categoryRef} accessibilityRole="radiogroup" style={styles.categoryGrid}>
                {CATEGORIES.map((item) => {
                  const selected = category === item;
                  return (
                    <Pressable
                      key={item}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      onPress={() => update(setCategory, 'category')(item)}
                      style={[styles.categoryOption, selected && styles.categorySelected, errors.category && styles.categoryError]}
                    >
                      <Text style={[styles.categoryText, selected && styles.categoryTextSelected]}>{item}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {errors.category ? <Text style={styles.errorText}>{errors.category}</Text> : null}

              <FieldLabel required>Incident title</FieldLabel>
              <TextInput ref={titleRef} accessibilityLabel="Incident title" maxLength={100} returnKeyType="next" onSubmitEditing={() => descriptionRef.current?.focus()} {...inputProps('title', setTitle, title, 'Briefly name the incident')} />
              {errors.title ? <Text style={styles.errorText}>{errors.title}</Text> : null}

              <FieldLabel required>Detailed description</FieldLabel>
              <TextInput
                accessibilityLabel="Detailed incident description"
                ref={descriptionRef}
                maxLength={1000}
                textAlignVertical="top"
                returnKeyType="next"
                blurOnSubmit
                onSubmitEditing={() => { Keyboard.dismiss(); setDatePickerOpen(true); }}
                {...inputProps('description', setDescription, description, 'Describe what happened and any immediate risks.', { multiline: true })}
              />
              <Text style={styles.characterCount}>{description.length}/1000</Text>
              {errors.description ? <Text style={styles.errorText}>{errors.description}</Text> : null}

              <FieldLabel required>Date and time</FieldLabel>
              <View ref={dateTimeRef} style={styles.dateTimeRow}>
                <View style={styles.dateTimeField}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Incident date${date ? `, ${date}` : ''}`} accessibilityState={{ expanded: datePickerOpen }} onPress={() => { Keyboard.dismiss(); setDatePickerOpen(true); }} style={[styles.input, styles.pickerInput, errors.date && styles.inputError]}>
                    <Text style={[styles.pickerValue, !date && styles.pickerPlaceholder]}>{date || 'YYYY-MM-DD'}</Text>
                    <Text style={styles.pickerIcon}>{'\u25BC'}</Text>
                  </Pressable>
                  {errors.date ? <Text style={styles.errorText}>{errors.date}</Text> : null}
                  {datePickerOpen ? <DateTimePicker value={parseDate(date) || new Date()} mode="date" display={Platform.OS === 'ios' ? 'compact' : 'default'} onChange={(event, selectedDate) => { setDatePickerOpen(Platform.OS === 'ios' && event.type !== 'dismissed'); if (selectedDate) { setDate(formatDate(selectedDate)); if (errors.date) setErrors((current) => ({ ...current, date: undefined })); } }} /> : null}
                </View>
                <View style={styles.dateTimeField}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Incident time${time ? `, ${time}` : ''}`} accessibilityState={{ expanded: timePickerOpen }} onPress={() => { Keyboard.dismiss(); setTimePickerOpen(true); }} style={[styles.input, styles.pickerInput, errors.time && styles.inputError]}>
                    <Text style={[styles.pickerValue, !time && styles.pickerPlaceholder]}>{time || 'HH:MM AM/PM'}</Text>
                    <Text style={styles.pickerIcon}>{'\u25BC'}</Text>
                  </Pressable>
                  {errors.time ? <Text style={styles.errorText}>{errors.time}</Text> : null}
                  {timePickerOpen ? <DateTimePicker value={parseTime(time) || new Date()} mode="time" display={Platform.OS === 'ios' ? 'compact' : 'default'} onChange={(event, selectedTime) => { setTimePickerOpen(Platform.OS === 'ios' && event.type !== 'dismissed'); if (selectedTime) { setTime(formatTime(selectedTime)); if (errors.time) setErrors((current) => ({ ...current, time: undefined })); locationRef.current?.focus(); } }} /> : null}
                </View>
              </View>

              <FieldLabel required>Incident location</FieldLabel>
              <TextInput
                ref={locationRef}
                accessibilityLabel="Incident location or address"
                maxLength={250}
                returnKeyType="next"
                onSubmitEditing={() => directionsRef.current?.focus()}
                {...inputProps('location', setLocation, location, 'Enter a street, sitio, or address')}
              />
              <View style={styles.locationActions}>
                <Text style={styles.locationHelp}>Type an address or optionally detect your current location.</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: locating }}
                  disabled={locating}
                  onPress={useCurrentLocation}
                  style={[styles.locationButton, locating && styles.locationButtonDisabled]}
                >
                  {locating ? <ActivityIndicator color={COLORS.primary} /> : <Text style={styles.locationButtonText}>Use Current Location</Text>}
                </Pressable>
              </View>
              {locationStatus ? <Text accessibilityLiveRegion="polite" style={styles.locationStatus}>{locationStatus}</Text> : null}
              {locationError ? <Text accessibilityLiveRegion="polite" style={styles.locationError}>{locationError}</Text> : null}
              {errors.location ? <Text style={styles.errorText}>{errors.location}</Text> : null}

              <FieldLabel>Additional directions or nearby landmark</FieldLabel>
              <TextInput
                ref={directionsRef}
                accessibilityLabel="Additional directions or nearby landmark"
                maxLength={250}
                returnKeyType="done"
                onSubmitEditing={Keyboard.dismiss}
                {...inputProps('directions', setDirections, directions, 'Optional directions to help identify the location')}
              />

              <FieldLabel>Photo attachment (optional)</FieldLabel>
              {attachment ? (
                <View style={styles.attachmentPreviewCard}>
                  <Image source={{ uri: attachment.uri }} style={styles.attachmentPreview} accessibilityLabel="Selected incident photo preview" />
                  <View style={styles.attachmentCopy}>
                    <Text numberOfLines={2} style={styles.attachmentTitle}>{attachment.name}</Text>
                    <Text style={styles.attachmentText}>Stored locally in this form preview.</Text>
                    <View style={styles.attachmentActions}>
                      <Pressable accessibilityRole="button" onPress={attachPhoto} style={styles.attachmentAction}>
                        <Text style={styles.attachmentActionText}>Replace</Text>
                      </Pressable>
                      <Pressable accessibilityRole="button" onPress={() => { setAttachment(null); setAttachmentError(''); }} style={styles.attachmentAction}>
                        <Text style={styles.removeAttachmentText}>Remove</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              ) : (
                <Pressable accessibilityRole="button" accessibilityLabel="Choose an incident photo from your gallery" disabled={pickingImage} onPress={attachPhoto} style={({ pressed }) => [styles.attachmentPlaceholder, pressed && styles.pressed, pickingImage && styles.locationButtonDisabled]}>
                  {pickingImage ? <ActivityIndicator color={COLORS.primary} style={styles.attachmentSpinner} /> : <Text style={styles.attachmentIcon}>{'\uFF0B'}</Text>}
                  <View style={styles.attachmentCopy}>
                    <Text style={styles.attachmentTitle}>No image selected</Text>
                    <Text style={styles.attachmentText}>Optional. Attach one image from your gallery.</Text>
                  </View>
                </Pressable>
              )}
              {attachmentError ? <Text accessibilityLiveRegion="polite" style={styles.locationError}>{attachmentError}</Text> : null}
              <Text style={styles.attachmentPrivacy}>One image maximum. The photo stays on this device.</Text>

              <View style={styles.actions}>
                <Pressable accessibilityRole="button" onPress={openReview} style={styles.primaryButton}>
                  <Text style={styles.primaryButtonText}>Review report</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={cancelReport} style={styles.cancelButton}>
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </Pressable>
              </View>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.white, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0 },
  flex: { flex: 1, backgroundColor: COLORS.background },
  header: { minHeight: 78, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.white, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  backButton: { ...BUTTON_CONTAINER, width: 44, height: 44, marginRight: 12 },
  backArrow: { color: COLORS.primary, fontSize: 34, lineHeight: 38 },
  headerCopy: { flex: 1 },
  headerTitle: { color: COLORS.primary, fontSize: 20, lineHeight: 25, fontWeight: '700' },
  headerSubtitle: { color: COLORS.muted, fontSize: 13, marginTop: 2 },
  content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: Platform.OS === 'android' ? 48 : 32 },
  previewNotice: { backgroundColor: COLORS.sage, borderLeftWidth: 4, borderLeftColor: COLORS.primary, padding: 13, marginBottom: 12 },
  previewNoticeTitle: { color: COLORS.primary, fontSize: 14, fontWeight: '700' },
  previewNoticeText: { color: COLORS.text, fontSize: 12, lineHeight: 18, marginTop: 3 },
  emergencyNotice: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.alertBackground, borderWidth: 1, borderColor: '#E7C9C2', padding: 13, marginBottom: 22 },
  emergencyMark: { width: 30, height: 30, lineHeight: 30, textAlign: 'center', color: COLORS.white, backgroundColor: COLORS.alert, borderRadius: 15, overflow: 'hidden', fontSize: 19, fontWeight: '700', marginRight: 11 },
  emergencyCopy: { flex: 1 },
  emergencyTitle: { color: COLORS.alert, fontSize: 14, fontWeight: '700' },
  emergencyText: { color: COLORS.text, fontSize: 12, lineHeight: 17, marginTop: 2 },
  sectionTitle: { color: COLORS.text, fontSize: 21, lineHeight: 27, fontWeight: '700' },
  sectionHint: { color: COLORS.muted, fontSize: 13, marginTop: 3, marginBottom: 17 },
  label: { color: COLORS.text, fontSize: 14, fontWeight: '600', marginBottom: 7, marginTop: 15 },
  required: { color: COLORS.alert },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryOption: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 13, borderWidth: 1, borderRadius: 8, borderColor: COLORS.border, backgroundColor: COLORS.white },
  categorySelected: { borderWidth: 2, borderColor: COLORS.primary, backgroundColor: COLORS.sage },
  categoryError: { borderColor: COLORS.alert },
  categoryText: { color: COLORS.text, fontSize: 13, fontWeight: '500' },
  categoryTextSelected: { color: COLORS.primary, fontWeight: '700' },
  input: { minHeight: 50, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, paddingHorizontal: 13, paddingVertical: 12, color: COLORS.text, fontSize: 15 },
  pickerInput: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 0 },
  pickerValue: { color: COLORS.text, fontSize: 14 },
  pickerPlaceholder: { color: COLORS.muted },
  pickerIcon: { color: COLORS.muted, fontSize: 11, marginLeft: 4 },
  inputError: { borderColor: COLORS.alert },
  multiline: { minHeight: 116, paddingTop: 12 },
  characterCount: { color: COLORS.muted, fontSize: 11, textAlign: 'right', marginTop: 4 },
  errorText: { color: COLORS.alert, fontSize: 12, marginTop: 5 },
  dateTimeRow: { flexDirection: 'row', gap: 10 },
  dateTimeField: { flex: 1, minWidth: 0 },
  locationActions: { marginTop: 6, gap: 10 },
  locationHelp: { color: COLORS.muted, fontSize: 12, lineHeight: 17 },
  locationButton: { ...BUTTON_CONTAINER, minHeight: 46, borderWidth: 1, borderColor: COLORS.primary, backgroundColor: COLORS.sage, paddingHorizontal: 12 },
  locationButtonDisabled: { opacity: 0.55 },
  locationButtonText: { ...BUTTON_LABEL, color: COLORS.primary, fontSize: 14, fontWeight: '700' },
  locationStatus: { color: COLORS.primary, fontSize: 12, lineHeight: 17, marginTop: 7 },
  locationError: { color: COLORS.alert, fontSize: 12, lineHeight: 17, marginTop: 7 },
  attachmentPlaceholder: { minHeight: 68, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: COLORS.border, borderStyle: 'dashed', backgroundColor: COLORS.white, paddingHorizontal: 12 },
  attachmentPreviewCard: { minHeight: 100, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, padding: 10 },
  attachmentPreview: { width: 82, height: 82, backgroundColor: COLORS.sage },
  attachmentIcon: { color: COLORS.muted, fontSize: 22, width: 30 },
  attachmentSpinner: { width: 30 },
  attachmentCopy: { flex: 1, paddingVertical: 10 },
  attachmentTitle: { color: COLORS.text, fontSize: 13, fontWeight: '600' },
  attachmentText: { color: COLORS.muted, fontSize: 11, lineHeight: 15, marginTop: 2 },
  attachmentActions: { flexDirection: 'row', gap: 18, marginTop: 7 },
  attachmentAction: { paddingVertical: 5 },
  attachmentActionText: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },
  removeAttachmentText: { color: COLORS.alert, fontSize: 12, fontWeight: '700' },
  attachmentPrivacy: { color: COLORS.muted, fontSize: 11, lineHeight: 16, marginTop: 6 },
  actions: { marginTop: 23, gap: 10 },
  pressed: { opacity: 0.8 },
  primaryButton: { ...BUTTON_CONTAINER, minHeight: 52, backgroundColor: COLORS.primary, paddingHorizontal: 16 },
  primaryButtonText: { ...BUTTON_LABEL, color: COLORS.white, fontSize: 15, fontWeight: '700' },
  secondaryButton: { ...BUTTON_CONTAINER, minHeight: 50, borderWidth: 1, borderColor: COLORS.primary, backgroundColor: COLORS.white, paddingHorizontal: 16 },
  secondaryButtonText: { ...BUTTON_LABEL, color: COLORS.primary, fontSize: 15, fontWeight: '700' },
  cancelButton: { ...BUTTON_CONTAINER, minHeight: 48, paddingHorizontal: 16 },
  cancelButtonText: { ...BUTTON_LABEL, color: COLORS.muted, fontSize: 14, fontWeight: '600' },
  reviewCard: { borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, paddingHorizontal: 14, marginTop: 3 },
  reviewImage: { width: '100%', height: 190, marginTop: 12, backgroundColor: COLORS.sage, resizeMode: 'cover' },
  reviewRow: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  reviewLabel: { color: COLORS.muted, fontSize: 12, fontWeight: '600' },
  reviewValue: { color: COLORS.text, fontSize: 14, lineHeight: 20, marginTop: 4 },
  notSubmittedNotice: { backgroundColor: COLORS.alertBackground, padding: 12, marginTop: 14 },
  notSubmittedText: { color: COLORS.alert, fontSize: 12, lineHeight: 18, fontWeight: '500' },
});
