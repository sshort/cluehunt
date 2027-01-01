import { CameraView } from 'expo-camera';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { PermissionRow, useCamera } from './permissions';
import { Button, Card, Notice } from './ui';

/** The camera, reading QR codes. Off while its screen is hidden or the app is in the background. */
export function Scanner({ onCode, paused }: { onCode: (text: string) => void; paused?: boolean }) {
  const camera = useCamera();
  const focused = useIsFocused();
  const [front, setFront] = useState(AppState.currentState === 'active');
  const [torch, setTorch] = useState(false);
  const [error, setError] = useState('');
  const last = useRef({ text: '', at: 0 });
  useEffect(() => {
    const s = AppState.addEventListener('change', (now) => setFront(now === 'active'));
    return () => s.remove();
  }, []);

  if (camera.state !== 'ready') return camera.state === 'checking' ? null : <Card><PermissionRow kind="camera" permission={camera} /></Card>;
  const read = (text: string) => {
    const now = Date.now();
    if (text === last.current.text && now - last.current.at < 3000) return; // the camera reports the same code many times a second
    last.current = { text, at: now };
    onCode(text);
  };
  return (
    <View style={{ gap: 8 }}>
      <View style={s.box}>
        {focused && front && !error && (
          <CameraView style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={paused ? undefined : (r) => read(r.data)} onMountError={(e) => setError(e.message)} />
        )}
        <View pointerEvents="none" style={s.frame} />
      </View>
      {error ? <Notice kind="error">The camera didn’t start. Type the code instead.</Notice> : <Button kind="plain" small title={torch ? 'Turn the light off' : 'Turn the light on'} onPress={() => setTorch(!torch)} />}
    </View>
  );
}

const s = StyleSheet.create({
  box: { height: 320, borderRadius: 18, overflow: 'hidden', backgroundColor: '#1B211E', alignItems: 'center', justifyContent: 'center' },
  frame: { width: 200, height: 200, borderWidth: 3, borderColor: '#FFFFFF', borderRadius: 18 },
});
