import { ActionSheetIOS, Alert, Linking, Platform } from 'react-native';

async function open(url: string, fallback?: string) {
  try {
    await Linking.openURL(url);
  } catch {
    if (fallback) await Linking.openURL(fallback).catch(() => {});
    else Alert.alert("Couldn't open", 'Your phone could not open this link.');
  }
}

export function callParish(phone: string, name: string) {
  const digits = phone.replace(/[^\d+]/g, '');
  if (Platform.OS === 'web') {
    void open(`tel:${digits}`);
    return;
  }
  Alert.alert(name, phone, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Call', onPress: () => void open(`tel:${digits}`) },
  ]);
}

export function openDirections(lat: number, lng: number, name: string) {
  const label = encodeURIComponent(name);
  const google = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title: `Directions to ${name}`, options: ['Apple Maps', 'Google Maps', 'Cancel'], cancelButtonIndex: 2 },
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
