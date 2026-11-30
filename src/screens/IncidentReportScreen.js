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
import { submitIncidentReport } from '../services/authApi';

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
const MAX_PHOTO_SIZE = 5 * 1024 * 1024;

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

function hasValidCoordinates(position) {
  const { latitude, longitude } = position?.coords || {};
  return Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
    && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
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

function formatSubmissionTimestamp(value) {
  if (!value) return 'Not available';
  const parsed = new Date(value);
  const dateText = new Intl.DateTimeFormat('en-PH', { timeZone:'Asia/Manila', year:'numeric', month:'long', day:'numeric' }).format(parsed);
  const timeText = new Intl.DateTimeFormat('en-PH', { timeZone:'Asia/Manila', hour:'numeric', minute:'2-digit', hour12:true }).format(parsed);
  return `${dateText} \u00B7 ${timeText} PHT`;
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

export default function IncidentReportScreen({ onBack, onViewHistory, authToken, onSubmitted }) {
  const [category, setCategory] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [incidentTimeMode, setIncidentTimeMode] = useState('exact');
  const [timeChoice, setTimeChoice] = useState('');
  const [quickTimeChoice, setQuickTimeChoice] = useState('');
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
  const [officialSubmittedAt, setOfficialSubmittedAt] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({});
  const scrollRef = useRef(null);
  const categoryRef = useRef(null);
  const dateTimeRef = useRef(null);
  const titleRef = useRef(null);
  const descriptionRef = useRef(null);
  const locationRef = useRef(null);
  const directionsRef = useRef(null);
  const currentLocationRequestRef = useRef(null);

  const validate = () => {
    const nextErrors = {};
    if (!category) nextErrors.category = 'Choose an incident category.';
    if (!title.trim()) nextErrors.title = 'Enter a short incident title.';
    if (!description.trim()) nextErrors.description = 'Describe what happened.';
    if ((date && !parseDate(date.trim())) || (time && !parseTime(time.trim())) || (time && !date) || (incidentTimeMode === 'approximate' && !timeChoice) || (incidentTimeMode === 'unknown' && time)) nextErrors.date = 'Choose a valid incident date and indicate whether the selected time is exact or approximate.';
    if (!location.trim()) nextErrors.location = 'Enter the incident location.';
    setErrors(nextErrors);
    return nextErrors;
  };

  const setQuickOccurrence = (choice) => {
    const now = new Date();
    const occurred = new Date(now);
    if (choice === 'earlier') occurred.setMinutes(Math.max(0, now.getMinutes() - 30));
    if (choice === 'yesterday') occurred.setDate(occurred.getDate() - 1);
    setDate(formatDate(occurred));
    setTime(formatTime(occurred));
    setIncidentTimeMode('exact');
    setTimeChoice('exact');
    setQuickTimeChoice(choice);
    setDatePickerOpen(false);
    setTimePickerOpen(choice === 'earlier' || choice === 'yesterday');
  };

  const chooseOccurrenceMode = (mode) => {
    setIncidentTimeMode(mode);
    setTimeChoice(mode);
    setQuickTimeChoice('custom');
    if (mode === 'unknown') setTime('');
    if (mode !== 'unknown' && !time) setTime(formatTime(parseDate(date) || new Date()));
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

  const submitReport = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const result = await submitIncidentReport(authToken, {
        category, title: title.trim(), description: description.trim(),
        incidentDate: date || null, incidentTime: incidentTimeMode === 'unknown' ? null : (time || null), incidentTimeAccuracy: timeChoice || null,
        location: location.trim(), directions: directions.trim(),
        attachment: attachment ? { name: attachment.name, data: attachment.data } : null,
      });
      setOfficialSubmittedAt(result.submittedAt);
      setConfirmed(true);
      onSubmitted?.(result);
    } catch (error) {
      Alert.alert('Report could not be submitted', error.message || 'Please try again.');
    } finally { setSubmitting(false); }
  };

  const detectCurrentLocation = async () => {
    if (locating) return;
    setLocating(true);
    setLocationError('');
    setLocationStatus('Requesting location permission...');
    try {
      const existingPermission = await Location.getForegroundPermissionsAsync();
      const permission = existingPermission.status === 'granted'
        ? existingPermission
        : await Location.requestForegroundPermissionsAsync();
      console.info('[IncidentReport location] foreground permission:', permission);
      if (permission.status !== 'granted') {
        setLocationStatus('');
        setLocationError('Location permission was denied. You can still enter the address manually.');
        return;
      }

      setLocationStatus('Getting your current location...');
      let position = null;
      let servicesEnabled = null;
      try {
        servicesEnabled = await Location.hasServicesEnabledAsync();
        console.info('[IncidentReport location] services enabled:', servicesEnabled);
      } catch (error) {
        console.error('[IncidentReport location] unable to check location services:', error);
      }
      if (servicesEnabled !== false) {
        try {
          // Balanced accuracy can use network providers; keep the wait bounded for a responsive form.
          let timeoutId;
          try {
            let currentLocationRequest = currentLocationRequestRef.current;
            if (!currentLocationRequest) {
              currentLocationRequest = Location.getCurrentPositionAsync({
                accuracy: Location.Accuracy.Balanced,
                mayShowUserSettingsDialog: true,
              });
              currentLocationRequestRef.current = currentLocationRequest;
              currentLocationRequest.then(
                () => {
                  if (currentLocationRequestRef.current === currentLocationRequest) currentLocationRequestRef.current = null;
                },
                () => {
                  if (currentLocationRequestRef.current === currentLocationRequest) currentLocationRequestRef.current = null;
                },
              );
            }
            const currentPosition = await Promise.race([
              currentLocationRequest,
              new Promise((_, reject) => {
                timeoutId = setTimeout(() => reject(new Error('LOCATION_TIMEOUT')), 30000);
              }),
            ]);
            console.info('[IncidentReport location] getCurrentPositionAsync result:', currentPosition);
            if (hasValidCoordinates(currentPosition)) position = currentPosition;
            else console.warn('[IncidentReport location] current position returned invalid coordinates; trying cached position');
          } finally {
            clearTimeout(timeoutId);
          }
        } catch (error) {
          if (error?.message === 'LOCATION_TIMEOUT') {
            console.warn('[IncidentReport location] current location request timed out; trying cached position');
          } else {
            console.error('[IncidentReport location] getCurrentPositionAsync failed:', error, {
              name: error?.name,
              message: error?.message,
              code: error?.code,
              stack: error?.stack,
            });
          }
        }
      }
      if (!position) {
        try {
          const lastKnownPosition = await Location.getLastKnownPositionAsync();
          console.info('[IncidentReport location] getLastKnownPositionAsync result:', lastKnownPosition);
          if (hasValidCoordinates(lastKnownPosition)) position = lastKnownPosition;
          else console.warn('[IncidentReport location] no valid cached coordinates available');
        } catch (error) {
          console.error('[IncidentReport location] getLastKnownPositionAsync failed:', error, {
            name: error?.name,
            message: error?.message,
            code: error?.code,
            stack: error?.stack,
          });
        }
      }
      if (!position) {
        console.error('[IncidentReport location] no coordinates returned by current or cached position APIs');
        setLocationStatus('');
        setLocationError(servicesEnabled === false
          ? 'Location services appear to be turned off, or no recent location is available. Enable them, try again, or enter the address manually.'
          : 'Could not detect a location right now. Check your device location settings, try again, or enter the address manually.');
        return;
      }
      const { latitude, longitude } = position.coords;
      console.info('[IncidentReport location] using coordinates:', {
        latitude,
        longitude,
        accuracy: position.coords.accuracy,
        timestamp: position.timestamp,
        mocked: position.mocked,
      });
      let address = '';

      try {
        const results = await Location.reverseGeocodeAsync({ latitude, longitude });
        console.info('[IncidentReport location] reverseGeocodeAsync result:', results);
        const result = results[0];
        if (result) {
          address = [result.name, result.street, result.district, result.city, result.region]
            .filter(Boolean)
            .filter((part, index, parts) => parts.indexOf(part) === index)
            .join(', ');
        }
      } catch (error) {
        // Coordinates remain available when reverse geocoding is unavailable.
        console.error('[IncidentReport location] reverseGeocodeAsync failed; retaining coordinates:', error, {
          name: error?.name,
          message: error?.message,
          code: error?.code,
          stack: error?.stack,
        });
      }

      const detectedLocation = address || `Coordinates: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
      setLocation(detectedLocation);
      if (errors.location) setErrors((current) => ({ ...current, location: undefined }));
      setLocationStatus(address
        ? 'Location detected. You can edit this address.'
        : 'Coordinates detected; address lookup was unavailable. You can edit this field.');
    } catch (error) {
      setLocationStatus('');
      console.error('[IncidentReport location] detection failed:', error, {
        name: error?.name,
        message: error?.message,
        code: error?.code,
        stack: error?.stack,
      });
      setLocationError('Could not detect your location. Check your device settings, try again, or enter the address manually.');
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
        base64: true,
      });
      if (result.canceled) return;

      const selected = result.assets?.[0];
      if (!selected) {
        setAttachmentError('No image was selected. Please try again.');
        return;
      }

      const supportedTypes = ['image/jpeg', 'image/png', 'image/webp'];
      const mimeType = selected.mimeType?.toLowerCase() || 'image/jpeg';
      const extension = selected.fileName?.split('.').pop()?.toLowerCase()
        || selected.uri.split('?')[0].split('.').pop()?.toLowerCase();
      const supportedExtensions = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'];
      if (!selected.base64 || (!supportedTypes.includes(mimeType) && !supportedExtensions.includes(extension))) {
        setAttachmentError('That image format is not supported. Choose a JPG, PNG, or WebP image.');
        return;
      }
      if (selected.fileSize > MAX_PHOTO_SIZE || Math.ceil(selected.base64.length * 0.75) > MAX_PHOTO_SIZE) {
        setAttachmentError('Choose an image smaller than 5 MB.');
        return;
      }

      setAttachment({
        data: `data:image/jpeg;base64,${selected.base64}`,
        name: selected.fileName || `Incident photo.${extension || 'jpg'}`,
        mimeType: 'image/jpeg',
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
            <Text style={styles.previewNoticeTitle}>Report information</Text>
            <Text style={styles.previewNoticeText}>Reports are saved securely when submitted. Call 911 for urgent emergencies.</Text>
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
              <Text style={styles.sectionTitle}>Report submitted</Text>
              <Text style={styles.sectionHint}>Your report was recorded by the barangay system.</Text>
              <View style={styles.submissionTimestamp}><Text style={styles.timestampLabel}>Report submitted</Text><Text style={styles.timestampValue}>{formatSubmissionTimestamp(officialSubmittedAt)}</Text></View>
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" onPress={() => { setConfirmed(false); setReviewing(false); }} style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonText}>Edit Report</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={onBack} style={styles.primaryButton}>
                  <Text style={styles.primaryButtonText}>Done</Text>
                </Pressable>
              </View>
              <Pressable accessibilityRole="button" onPress={onViewHistory} style={styles.historyLinkButton}>
                <Text style={styles.historyLinkText}>View my incident reports</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.sectionTitle}>Incident Details</Text>
              <Text style={styles.sectionHint}>Check the information before submitting.</Text>
              <View style={styles.reviewCard}>
                <ReviewRow label="Incident Category" value={category} />
                <ReviewRow label="Incident Title" value={title.trim()} />
                <ReviewRow label="When did the incident happen?" value={date ? `${date.trim()}${time ? ` · ${time.trim()}` : incidentTimeMode === 'unknown' ? ' · Time unknown' : ''}${incidentTimeMode === 'approximate' ? ' (approximate)' : ''}` : 'Not provided'} />
                <ReviewRow label="Incident Location" value={location.trim()} />
                <ReviewRow label="Additional Directions" value={directions.trim()} />
                <ReviewRow label="Detailed Description" value={description.trim()} />
                {attachment ? <ReviewRow label="Photo Attachment" value={attachment.name} /> : null}
              </View>
              {attachment ? <Image source={{ uri: attachment.data }} style={styles.reviewImage} accessibilityLabel="Selected incident photo preview" /> : null}
              <View style={styles.notSubmittedNotice}>
                <Text style={styles.notSubmittedText}>This report has not been submitted. No information has been sent.</Text>
              </View>
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" onPress={() => setReviewing(false)} style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonText}>Edit Report</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={submitting} onPress={submitReport} style={[styles.primaryButton,submitting&&styles.locationButtonDisabled]}>
                  {submitting?<ActivityIndicator color={COLORS.white}/>:<Text style={styles.primaryButtonText}>Submit Report</Text>}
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
              <TextInput ref={titleRef} accessibilityLabel="Incident title" maxLength={100} returnKeyType="done" onSubmitEditing={Keyboard.dismiss} {...inputProps('title', setTitle, title, 'Briefly name the incident')} />
              {errors.title ? <Text style={styles.errorText}>{errors.title}</Text> : null}

              <Text style={styles.incidentTimeTitle}>When did the incident happen? <Text style={styles.optionalLabel}>Optional</Text></Text>
              <Text style={styles.incidentTimeHelp}>Enter the date and time when the incident actually occurred. This is different from your report submission date.</Text>
              <View ref={dateTimeRef} style={styles.quickGrid}>
                {[
                  { key: 'justNow', label: 'Just Now', icon: '\u25f7' },
                  { key: 'earlier', label: 'Earlier Today', icon: '\u2600' },
                  { key: 'yesterday', label: 'Yesterday', icon: '\u25f4' },
                  { key: 'custom', label: 'Choose Date & Time', icon: '\u25a6' },
                ].map((option) => <Pressable key={option.key} accessibilityRole="button" accessibilityState={{ selected: quickTimeChoice === option.key }} onPress={() => { if(option.key==='custom'){const now=new Date();if(!date)setDate(formatDate(now));if(!time)setTime(formatTime(now));setIncidentTimeMode('exact');setTimeChoice('exact');setQuickTimeChoice('custom');setDatePickerOpen(true);setTimePickerOpen(false);}else setQuickOccurrence(option.key); }} style={[styles.quickChoice,quickTimeChoice===option.key&&styles.quickChoiceSelected]}><Text style={[styles.quickIcon,quickTimeChoice===option.key&&styles.quickIconSelected]}>{option.icon}</Text><Text style={[styles.quickChoiceText,quickTimeChoice===option.key&&styles.quickChoiceTextSelected]}>{option.label}</Text></Pressable>)}
              </View>
              {['custom','unknown','earlier','yesterday'].includes(quickTimeChoice)?<View style={styles.customTimeCard}>
                <View style={styles.dateTimeRow}>
                  <View style={styles.dateTimeField}><Text style={styles.fieldLabel}>Incident Date</Text><Pressable accessibilityRole="button" accessibilityLabel={`Incident date${date?`, ${date}`:''}`} onPress={()=>{Keyboard.dismiss();setDatePickerOpen(true);setTimePickerOpen(false);}} style={[styles.input,styles.pickerInput,errors.date&&styles.inputError]}><Text style={[styles.pickerValue,!date&&styles.pickerPlaceholder]}>{date||'Select incident date'}</Text><Text style={styles.pickerIcon}>{'\u2304'}</Text></Pressable></View>
                  <View style={styles.dateTimeField}><Text style={styles.fieldLabel}>Incident Time</Text><Pressable accessibilityRole="button" accessibilityLabel={`Incident time${time?`, ${time}`:''}`} disabled={!date||incidentTimeMode==='unknown'} onPress={()=>{Keyboard.dismiss();setTimePickerOpen(true);setDatePickerOpen(false);}} style={[styles.input,styles.pickerInput,(!date||incidentTimeMode==='unknown')&&styles.timeDisabled]}><Text style={[styles.pickerValue,!time&&styles.pickerPlaceholder]}>{time||'Select time'}</Text><Text style={styles.pickerIcon}>{'\u2304'}</Text></Pressable></View>
                </View>
                {datePickerOpen?<DateTimePicker value={parseDate(date)||new Date()} maximumDate={new Date()} mode="date" display={Platform.OS==='ios'?'compact':'default'} onChange={(event,selectedDate)=>{setDatePickerOpen(Platform.OS==='ios'&&event.type!=='dismissed');if(selectedDate){setDate(formatDate(selectedDate));setQuickTimeChoice('custom');if(errors.date)setErrors(current=>({...current,date:undefined}));}}}/>:null}
                {timePickerOpen?<DateTimePicker value={parseTime(time)||new Date()} mode="time" display={Platform.OS==='ios'?'compact':'default'} onChange={(event,selectedTime)=>{setTimePickerOpen(Platform.OS==='ios'&&event.type!=='dismissed');if(selectedTime){const now=new Date();const chosenDate=parseDate(date);const candidate=new Date(selectedTime);if(chosenDate)candidate.setFullYear(chosenDate.getFullYear(),chosenDate.getMonth(),chosenDate.getDate());if(chosenDate&&formatDate(chosenDate)===formatDate(now)&&candidate>now){Alert.alert('Future time not allowed','Choose a time that has already occurred.');return;}setTime(formatTime(selectedTime));setIncidentTimeMode('exact');setTimeChoice('exact');if(errors.time)setErrors(current=>({...current,time:undefined}));}}}/>:null}
                <Text style={styles.fieldLabel}>Time accuracy</Text><View style={styles.modeRow}>{[{key:'exact',label:'Exact time'},{key:'approximate',label:'Approximate'},{key:'unknown',label:'Unknown'}].map(item=><Pressable key={item.key} accessibilityRole="radio" accessibilityState={{checked:incidentTimeMode===item.key}} onPress={()=>chooseOccurrenceMode(item.key)} style={[styles.modeOption,incidentTimeMode===item.key&&styles.modeOptionSelected]}><Text style={[styles.modeText,incidentTimeMode===item.key&&styles.modeTextSelected]}>{item.label}</Text></Pressable>)}</View>
                {errors.date||errors.time?<Text style={styles.errorText}>{errors.date||errors.time}</Text>:null}
              </View>:null}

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
                returnKeyType="next"
                onSubmitEditing={() => descriptionRef.current?.focus()}
                {...inputProps('directions', setDirections, directions, 'Optional directions to help identify the location')}
              />

              <FieldLabel required>Detailed description</FieldLabel>
              <TextInput
                accessibilityLabel="Detailed incident description"
                ref={descriptionRef}
                maxLength={1000}
                textAlignVertical="top"
                returnKeyType="done"
                blurOnSubmit
                onSubmitEditing={Keyboard.dismiss}
                {...inputProps('description', setDescription, description, 'Describe what happened and any immediate risks.', { multiline: true })}
              />
              <Text style={styles.characterCount}>{description.length}/1000</Text>
              {errors.description ? <Text style={styles.errorText}>{errors.description}</Text> : null}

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
  previewNotice: { backgroundColor: COLORS.sage, padding: 13, marginBottom: 12 },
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
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8, marginTop: 9 },
  quickChoice: { width: '48%', minHeight: 62, justifyContent: 'center', alignItems: 'center', gap: 3, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 7, backgroundColor: COLORS.white },
  quickChoiceSelected: { borderColor: COLORS.primary, backgroundColor: COLORS.sage },
  quickIcon: { color: COLORS.muted, fontSize: 16, lineHeight: 19, textAlign: 'center' },
  quickIconSelected: { color: COLORS.primary },
  quickChoiceText: { color: COLORS.text, fontSize: 12, lineHeight: 16, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  quickChoiceTextSelected: { color: COLORS.primary, fontWeight: '700' },
  customTimeCard: { marginTop: 10, padding: 11, borderRadius: 9, backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.border },
  timeDisabled: { opacity: 0.5 },
  modeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 4 },
  modeOption: { minHeight: 38, justifyContent: 'center', borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 10, backgroundColor: COLORS.white },
  modeOptionSelected: { borderColor: COLORS.primary, backgroundColor: COLORS.sage },
  modeText: { color: COLORS.muted, fontSize: 11, fontWeight: '600' },
  modeTextSelected: { color: COLORS.primary, fontWeight: '700' },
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
  historyLinkButton: { alignItems: 'center', paddingVertical: 13 },
  historyLinkText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
  cancelButton: { ...BUTTON_CONTAINER, minHeight: 48, paddingHorizontal: 16 },
  cancelButtonText: { ...BUTTON_LABEL, color: COLORS.muted, fontSize: 14, fontWeight: '600' },
  reviewCard: { borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, paddingHorizontal: 14, marginTop: 3 },
  reviewImage: { width: '100%', height: 190, marginTop: 12, backgroundColor: COLORS.sage, resizeMode: 'cover' },
  reviewRow: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  reviewLabel: { color: COLORS.muted, fontSize: 12, fontWeight: '600' },
  reviewValue: { color: COLORS.text, fontSize: 14, lineHeight: 20, marginTop: 4 },
  notSubmittedNotice: { backgroundColor: COLORS.alertBackground, padding: 12, marginTop: 14 },
  notSubmittedText: { color: COLORS.alert, fontSize: 12, lineHeight: 18, fontWeight: '500' },
  submissionTimestamp: { backgroundColor: '#EAF1E9', borderWidth: 1, borderColor: '#CED9CE', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 13, marginTop: 9, marginBottom: 14 },
  timestampHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  timestampHeadingCopy: { flex: 1, minWidth: 0 },
  lockIcon: { color: COLORS.primary, fontSize: 15, lineHeight: 20, marginTop: 1 },
  timestampLabel: { color: COLORS.primary, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  automaticLabel: { color: COLORS.primary, fontSize: 11, lineHeight: 16, fontWeight: '600', marginTop: 2 },
  timestampValue: { color: COLORS.text, fontSize: 13, lineHeight: 18, fontWeight: '600', marginTop: 9 },
  timestampHelp: { color: COLORS.muted, fontSize: 11, lineHeight: 16, marginTop: 4 },
  incidentTimeTitle: { color: COLORS.text, fontSize: 14, fontWeight: '700', marginTop: 15 },
  optionalLabel: { color: COLORS.muted, fontSize: 12, fontWeight: '600' },
  incidentTimeHelp: { color: COLORS.muted, fontSize: 12, lineHeight: 17, marginTop: 4, marginBottom: 3 },
  fieldLabel: { color: COLORS.text, fontSize: 12, fontWeight: '600', marginBottom: 6 },
});
