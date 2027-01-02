// The app's look: the website player's colours, with native controls. Follows the hunt's
// Outdoor, Indoor or Automatic choice, or the player's own for this phone.
import { createContext, useContext, useRef, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLook } from './look';
import { E, type Hunt } from './shared';

const light = { bg: '#F5F3EE', card: '#FFFFFF', ink: '#1F2A24', body: '#4A524D', border: '#DDD8CC', green: '#2F6B4F', onGreen: '#FFFFFF', tint: '#E6F0EA', brass: '#E3B861', brassText: '#7A5A10', warn: '#FBF1DA', error: '#A3402D', errorBg: '#FBEAE4' };
const dark: typeof light = { bg: '#141A17', card: '#1F2824', ink: '#F0EEE7', body: '#C3CBC6', border: '#36423B', green: '#7FC4A1', onGreen: '#10201A', tint: '#25382F', brass: '#E3B861', brassText: '#EBCB88', warn: '#3A3220', error: '#F0A08C', errorBg: '#40261F' };
export type Colours = typeof light;

const Theme = createContext<Colours>(light);
export const useColours = () => useContext(Theme);
export const useIsDark = () => useContext(Theme) === dark;

export function ThemeProvider({ hunt, children }: { hunt?: Hunt | null; children: ReactNode }) {
  const phone = useColorScheme();
  const look = useLook();
  const want = !hunt ? 'auto' : look === 'hunt' ? E.playerThemeOf(hunt) : look;
  const isDark = want === 'auto' ? phone === 'dark' : want === 'indoor';
  return <Theme.Provider value={isDark ? dark : light}><StatusBar style={isDark ? 'light' : 'dark'} />{children}</Theme.Provider>;
}

const ToEnd = createContext<() => void>(() => undefined);
/** Brings the bottom of the page into view, for something that has just appeared there. */
export const useToEnd = () => useContext(ToEnd);

/** A scrolling page that keeps clear of the notch and the keyboard. `tabs`: there's a tab bar below. */
export function Page({ children, tabs }: { children: ReactNode; tabs?: boolean }) {
  const c = useColours();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const toEnd = useRef(() => void setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 150)).current;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={tabs ? ['top', 'left', 'right'] : undefined}>
      <ScrollView ref={scroll} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets><ToEnd.Provider value={toEnd}>{children}</ToEnd.Provider></ScrollView>
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColours();
  return <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }, style]}>{children}</View>;
}

export const Row = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[s.row, style]}>{children}</View>;

type Words = { children: ReactNode; style?: StyleProp<TextStyle>; selectable?: boolean };
export const H1 = ({ children, style }: Words) => <Text accessibilityRole="header" style={[s.h1, { color: useColours().ink }, style]}>{children}</Text>;
export const H2 = ({ children, style }: Words) => <Text accessibilityRole="header" style={[s.h2, { color: useColours().ink }, style]}>{children}</Text>;
export const P = ({ children, style }: Words) => <Text style={[s.p, { color: useColours().ink }, style]}>{children}</Text>;
export const Small = ({ children, style, selectable }: Words) => <Text selectable={selectable} style={[s.small, { color: useColours().body }, style]}>{children}</Text>;

export function Button({ title, onPress, disabled, kind = 'main', small }: { title: string; onPress: () => void; disabled?: boolean; kind?: 'main' | 'brass' | 'outline' | 'plain'; small?: boolean }) {
  const c = useColours();
  const bg = { main: c.green, brass: c.brass, outline: 'transparent', plain: 'transparent' }[kind];
  const fg = { main: c.onGreen, brass: '#2A1E06', outline: c.ink, plain: c.green }[kind];
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} hitSlop={6}
      style={({ pressed }) => [small ? s.smallButton : s.button, { backgroundColor: bg, borderColor: kind === 'outline' ? c.ink : 'transparent', opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }]}>
      <Text style={{ color: fg, fontWeight: '600', fontSize: small ? 14 : 16, textAlign: 'center' }}>{title}</Text>
    </Pressable>
  );
}

export function Field({ label, style, ...input }: TextInputProps & { label: string }) {
  const c = useColours();
  return (
    <View style={{ gap: 6 }}>
      <P style={{ fontWeight: '500' }}>{label}</P>
      <TextInput testID={label} accessibilityLabel={label} placeholderTextColor={c.body} autoCorrect={false} style={[s.field, { color: c.ink, backgroundColor: c.card, borderColor: c.border }, style]} {...input} />
    </View>
  );
}

export function Notice({ children, kind = 'note' }: { children: ReactNode; kind?: 'note' | 'ok' | 'error' }) {
  const c = useColours();
  const [bg, fg] = { note: [c.warn, c.ink], ok: [c.tint, c.ink], error: [c.errorBg, c.error] }[kind];
  return (
    <View accessibilityLiveRegion="polite" accessibilityRole={kind === 'error' ? 'alert' : undefined} style={[s.notice, { backgroundColor: bg }]}>
      {typeof children === 'string' ? <P style={{ color: fg }}>{children}</P> : children}
    </View>
  );
}

/** One of a few choices. */
export function Choice<T extends string>({ options, value, onChange }: { options: [T, string][]; value: T; onChange: (v: T) => void }) {
  const c = useColours();
  return (
    <View style={[s.choice, { borderColor: c.border }]}>
      {options.map(([v, label]) => (
        <Pressable key={v} accessibilityRole="button" accessibilityState={{ selected: v === value }} onPress={() => onChange(v)} style={[s.choiceItem, v === value && { backgroundColor: c.tint }]}>
          <Text style={{ color: c.ink, fontWeight: v === value ? '600' : '400' }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  page: { padding: 20, gap: 14, flexGrow: 1 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  h1: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  h2: { fontSize: 17, lineHeight: 23, fontWeight: '600' },
  p: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 20 },
  button: { minHeight: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 18, justifyContent: 'center' },
  smallButton: { minHeight: 40, borderRadius: 10, borderWidth: 1, paddingHorizontal: 14, justifyContent: 'center' },
  field: { minHeight: 50, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 17 },
  notice: { borderRadius: 12, padding: 12, gap: 6 },
  choice: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  choiceItem: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
});
