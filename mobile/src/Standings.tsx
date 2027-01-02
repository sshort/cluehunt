// The leaderboard's rows, and a team's badge.
import { Image, Text, View } from 'react-native';
import type { Standing } from './core/standings';
import { pictureUri } from './pictures';
import type { TeamMark } from './shared';
import { P, Small, useColours } from './ui';

/** A team's logo where it has one, else its symbol. Nothing without either. */
export function TeamBadge({ mark, size = 28 }: { mark?: TeamMark; size?: number }) {
  if (mark?.logo) return <Image accessible={false} source={{ uri: pictureUri(mark.logo) }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return mark?.symbol ? <Text accessible={false} style={{ fontSize: Math.round(size * 0.8) }}>{mark.symbol}</Text> : null;
}

/** With `limit`, the top few plus this player's own row if it's further down. */
export function StandingsList({ rows, limit = Infinity }: { rows: Standing[]; limit?: number }) {
  const c = useColours();
  return (
    <View style={{ gap: 8 }}>
      {rows.filter((r, i) => i < limit || r.mine).map((r) => (
        <View key={r.key} accessible accessibilityLabel={`${r.rank}. ${r.name}, ${r.pts === null ? 'points hidden' : `${r.pts} points`}${r.pts === null ? '' : `. ${r.meta}`}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: r.mine ? c.tint : c.card, borderColor: r.mine ? c.green : c.border }}>
          <P style={{ minWidth: 24, textAlign: 'center', fontSize: 18, fontWeight: '700' }}>{r.rank}</P>
          <TeamBadge mark={r.mark} />
          <View style={{ flex: 1 }}>
            <P style={{ fontWeight: '600' }}>{r.name}</P>
            <Small>{r.meta}</Small>
          </View>
          <P style={{ fontWeight: '700' }}>{r.pts ?? '•••'}</P>
        </View>
      ))}
    </View>
  );
}
