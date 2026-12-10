import { t } from '@parish/shared/strings';
import { Alert, Platform, Share } from 'react-native';

/** The web app, where shared links open (and where the app's own links will open later). */
const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL ?? 'https://anthonyalpha.netlify.app';

function linkTo(path: string) {
  // On GitHub Pages the web app lives in a sub-folder (EXPO_PUBLIC_BASE_URL, e.g. /Anthony-_App).
  const base = Platform.OS === 'web' && typeof window !== 'undefined'
    ? `${window.location.origin}${process.env.EXPO_PUBLIC_BASE_URL ?? ''}`
    : WEB_URL;
  return `${base}${path}`;
}

/** The phone's share sheet; on a computer's browser, copies the link instead. */
export async function shareLink(text: string, path: string): Promise<void> {
  const url = linkTo(path);
  try {
    if (Platform.OS !== 'web') {
      // iOS shows the link as a preview; Android needs it in the message itself.
      await Share.share(Platform.OS === 'ios' ? { message: text, url } : { message: `${text}\n${url}` });
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ title: text, text, url });
      return;
    }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    if (typeof window !== 'undefined') window.alert(`${t.community.linkCopied}. ${t.community.linkCopiedBody}`);
  } catch (e) {
    // Closing the share sheet isn't an error.
    if ((e as Error)?.name === 'AbortError') return;
    Alert.alert(t.errors.linkTitle, t.errors.linkBody);
  }
}
