// A stack of screens in the page's own colours. On iPhone the clock and battery take their colour from the screen shown,
// not from <StatusBar>, so each stack has to say: without it they're black on the dark look.
import { Stack } from 'expo-router';
import { useIsDark } from './ui';

export function Screens() {
  return <Stack screenOptions={{ headerShown: false, statusBarStyle: useIsDark() ? 'light' : 'dark' }} />;
}
