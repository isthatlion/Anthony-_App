import { Alert, Platform } from 'react-native';
import { t } from '@parish/shared/strings';

/** Asks before a destructive action. Alerts don't show on web, so the browser's own dialog is used there. */
export function confirmAction(title: string, message: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: t.common.cancel, style: 'cancel' },
    { text: t.settings.confirm, style: 'destructive', onPress: onConfirm },
  ]);
}
