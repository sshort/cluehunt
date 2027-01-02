// The open source software inside the app. The list is made by scripts/licences.mjs.
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import licences from '../src/licences.json';
import { Button, H1, P, Small, useColours } from '../src/ui';

interface Entry { name: string; version?: string; note?: string; licence: string; text: number }

export default function Licences() {
  const c = useColours();
  const [open, setOpen] = useState('');
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <FlatList<Entry>
        data={licences.list}
        keyExtractor={(l) => l.name}
        extraData={open}
        contentContainerStyle={{ padding: 20, gap: 4 }}
        ListHeaderComponent={(
          <View style={{ gap: 8, paddingBottom: 8 }}>
            <View style={{ alignItems: 'flex-start' }}><Button small kind="outline" title="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} /></View>
            <H1>Licences</H1>
            <P>Cluehunt is built with open source software. Thank you to everyone who made it. Tap one to read its licence.</P>
            <Small>On Android, codes are read by Google’s ML Kit, under Google’s own terms.</Small>
          </View>
        )}
        renderItem={({ item: l }) => (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === l.name }} onPress={() => setOpen(open === l.name ? '' : l.name)} style={{ paddingVertical: 10, borderTopWidth: 1, borderColor: c.border }}>
            <P style={{ fontWeight: '600' }}>{l.name}</P>
            <Small>{[l.version, l.note, l.licence].filter(Boolean).join(' · ')}</Small>
            {open === l.name && <Small style={{ paddingTop: 8 }}>{licences.texts[l.text]}</Small>}
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}
