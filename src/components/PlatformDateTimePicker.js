import { Platform } from 'react-native';
import NativeDateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

// @react-native-community/datetimepicker renders nothing on the web, so date
// and time fields could not be filled in a browser. This wrapper keeps the
// native picker on Android and iOS and shows the browser's own date or time
// input on the web. It calls onChange(event, date) and onValueChange(event, date)
// the same way the native picker does, so screens keep their existing handlers.
export { DateTimePickerAndroid };

const pad = (value) => String(value).padStart(2, '0');
const isValidDate = (value) => value instanceof Date && !Number.isNaN(value.getTime());
const toDateText = (value) => `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
const toTimeText = (value) => `${pad(value.getHours())}:${pad(value.getMinutes())}`;

export default function PlatformDateTimePicker(props) {
  if (Platform.OS !== 'web') return <NativeDateTimePicker {...props} />;

  const { value, mode = 'date', minimumDate, maximumDate, onChange, onValueChange } = props;
  const current = isValidDate(value) ? value : new Date();
  const isTime = mode === 'time';

  const handleChange = (event) => {
    const text = event.target.value;
    if (!text) return;
    const next = new Date(current.getTime());
    if (isTime) {
      const [hours, minutes] = text.split(':').map(Number);
      if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return;
      next.setHours(hours, minutes, 0, 0);
    } else {
      const [year, month, day] = text.split('-').map(Number);
      // Ignore half-typed years (the browser reports "0002-…" while typing).
      if (!Number.isFinite(year) || year < 1900 || !Number.isFinite(month) || !Number.isFinite(day)) return;
      next.setFullYear(year, month - 1, day);
      next.setHours(12, 0, 0, 0);
    }
    const pickerEvent = { type: 'set', nativeEvent: { timestamp: next.getTime() } };
    onValueChange?.(pickerEvent, next);
    onChange?.(pickerEvent, next);
  };

  return (
    <input
      aria-label={isTime ? 'Choose time' : 'Choose date'}
      type={isTime ? 'time' : 'date'}
      step={isTime ? 60 : undefined}
      defaultValue={isTime ? toTimeText(current) : toDateText(current)}
      min={!isTime && isValidDate(minimumDate) ? toDateText(minimumDate) : undefined}
      max={!isTime && isValidDate(maximumDate) ? toDateText(maximumDate) : undefined}
      onChange={handleChange}
      autoFocus
      style={{ width: '100%', boxSizing: 'border-box', marginTop: 8, padding: 10, fontSize: 16, borderRadius: 8, border: '1px solid #D8DED5', background: '#fff', color: '#303A35' }}
    />
  );
}