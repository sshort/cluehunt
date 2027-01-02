// Help, contact and the small print: at the foot of the first screen, so they're there before joining, and of the About tab.
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { SITE } from './game';
import { Button, Small } from './ui';

const version = Constants.expoConfig?.version ?? '';
export const openPage = (page: string) => void Linking.openURL(`${SITE}/${page}`);

export function InfoLinks() {
  const [email, setEmail] = useState('');
  useEffect(() => {
    let here = true;
    fetch(`${SITE}/api/site/privacy`).then((r) => r.json()).then((p: { contactEmail?: string }) => { if (here) setEmail(p.contactEmail ?? ''); }).catch(() => undefined); // the support page says it too
    return () => { here = false; };
  }, []);
  // What phone it is saves asking. Nothing about the player.
  const contact = () => {
    if (!email) return openPage('support');
    const body = `\n\n\nCluehunt app ${version}, ${Platform.OS === 'ios' ? 'iPhone, iOS' : 'Android'} ${Platform.Version}`;
    Linking.openURL(`mailto:${email}?subject=${encodeURIComponent('Cluehunt app')}&body=${encodeURIComponent(body)}`).catch(() => openPage('support')); // no email set up on this phone
  };
  const links: [string, () => void][] = [['Help', () => openPage('help')], ['Contact us', contact], ['Terms', () => openPage('terms')], ['Privacy', () => openPage('privacy')], ['About Cluehunt', () => openPage('about')], ['Licences', () => router.push('/licences')]];
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
        {links.map(([title, go]) => <Button key={title} kind="plain" small title={title} onPress={go} />)}
      </View>
      <Small style={{ textAlign: 'center' }}>App version {version}</Small>
    </View>
  );
}
