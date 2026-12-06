import { Alert, Platform } from 'react-native';

// React Native's Alert.alert does nothing on the web, so confirmations such as
// "Log out?" or "Approve application?" never appeared and their buttons never
// ran. showAlert keeps the native Alert on Android and iOS and uses the
// browser's own alert/confirm boxes on the web.
export function showAlert(title, message, buttons, options) {
  if (Platform.OS !== 'web') {
    Alert.alert(title, message, buttons, options);
    return;
  }

  const text = [title, message].filter(Boolean).join('\n\n');
  const list = Array.isArray(buttons) ? buttons.filter(Boolean) : [];
  const browser = typeof window !== 'undefined' ? window : null;

  if (!browser) return;

  if (list.length <= 1) {
    browser.alert(text);
    list[0]?.onPress?.();
    options?.onDismiss?.();
    return;
  }

  const cancel = list.find((button) => button.style === 'cancel') || null;
  const actions = list.filter((button) => button !== cancel);

  if (actions.length === 1) {
    if (browser.confirm(text)) actions[0].onPress?.();
    else cancel?.onPress?.();
    return;
  }

  // Three or more choices: offer each action in turn (OK picks it).
  for (const action of actions) {
    if (browser.confirm(`${text}\n\nChoose "${action.text}"?`)) {
      action.onPress?.();
      return;
    }
  }
  cancel?.onPress?.();
}