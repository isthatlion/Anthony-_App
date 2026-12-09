import { ActionSheetIOS, Alert, Linking, Platform } from 'react-native';
import { t } from '@parish/shared/strings';

async function open(url: string, fallback?: string) {
  try {
    await Linking.openURL(url);
  } catch {
    if (fallback) await Linking.openURL(fallback).catch(() => {});
    else Alert.alert(t.errors.linkTitle, t.errors.linkBody);
  }
}

export function callParish(phone: string, name: string) {
  const digits = phone.replace(/[^\d+]/g, '');
  if (Platform.OS === 'web') {
    void open(`tel:${digits}`);
    return;
  }
  Alert.alert(t.links.callTitle(name), phone, [
    { text: t.common.cancel, style: 'cancel' },
    { text: t.common.call, onPress: () => void open(`tel:${digits}`) },
  ]);
}

export function openDirections(lat: number, lng: number, name: string) {
  const label = encodeURIComponent(name);
  const google = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title: t.links.directionsTitle(name), options: [t.links.appleMaps, t.links.googleMaps, t.common.cancel], cancelButtonIndex: 2 },
      (i) => {
        if (i === 0) void open(`http://maps.apple.com/?daddr=${lat},${lng}&q=${label}`);
        if (i === 1) void open(`comgooglemaps://?daddr=${lat},${lng}&directionsmode=driving`, google);
      },
    );
  } else if (Platform.OS === 'android') {
    void open(`geo:0,0?q=${lat},${lng}(${label})`, google);
  } else {
    void open(google);
  }
}

export function openWebsite(url: string) {
  void open(url.startsWith('http') ? url : `https://${url}`);
}

/** Directions to a street address (for a group or event held away from the parish). */
export function openAddress(address: string) {
  const q = encodeURIComponent(address);
  const google = `https://www.google.com/maps/search/?api=1&query=${q}`;
  if (Platform.OS === 'ios') void open(`http://maps.apple.com/?q=${q}`, google);
  else if (Platform.OS === 'android') void open(`geo:0,0?q=${q}`, google);
  else void open(google);
}

export function sendEmail(address: string, subject?: string) {
  void open(`mailto:${address}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`);
}
