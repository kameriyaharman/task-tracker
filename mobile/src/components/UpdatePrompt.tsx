import { useEffect, useState } from 'react';
import { AppState, Linking, Modal, Pressable, Text, View } from 'react-native';

/** Build id baked into this APK by the build (GitHub run number + commit). Empty in dev builds. */
const MY_BUILD = process.env.EXPO_PUBLIC_BUILD ?? '';
const SITE = (process.env.EXPO_PUBLIC_API_URL ?? 'https://keshavkunj.com/api').replace(/\/api\/?$/, '');

/**
 * Checks keshavkunj.com/app/version.json when the app opens or comes back to the front.
 * If a newer APK is there, shows "Naya update" with a one-tap download — so every change reaches the phone.
 */
export function UpdatePrompt() {
  const [latest, setLatest] = useState<{ build: string; date?: string } | null>(null);
  const [later, setLater] = useState('');
  useEffect(() => {
    if (!MY_BUILD) return;
    const check = () =>
      fetch(`${SITE}/app/version.json?t=${Date.now()}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((v) => { if (v?.build && v.build !== MY_BUILD && Number(String(v.build).split('-')[0]) > Number(MY_BUILD.split('-')[0])) setLatest(v); })
        .catch(() => {});
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, []);
  if (!latest || later === latest.build) return null;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => setLater(latest.build)}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 }}>
        <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 22 }}>
          <Text style={{ fontSize: 20, fontWeight: '800', color: '#2B1A10' }}>🔔 Naya update aaya hai</Text>
          <Text style={{ fontSize: 15, color: '#5C4A3A', marginTop: 8, lineHeight: 21 }}>
            App ka naya version taiyaar hai. "Update karo" dabao, download hone ke baad file kholke Install dabao. Aapka login aur data waise hi rahega.
          </Text>
          <Pressable onPress={() => Linking.openURL(`${SITE}/app/keshav.apk?b=${latest.build}`)}
            style={{ marginTop: 18, backgroundColor: '#A8722C', borderRadius: 12, padding: 14, alignItems: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>⬇️ Update karo</Text>
          </Pressable>
          <Pressable onPress={() => setLater(latest.build)} style={{ marginTop: 10, padding: 10, alignItems: 'center' }}>
            <Text style={{ color: '#8A7867' }}>Baad mein</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
