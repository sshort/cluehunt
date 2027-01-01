// A Photo checkpoint: find the right photo and fit it in the frame. The matching is the website's (src/shared/photomatch.ts).
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { M, type Stop } from '../shared';
import { Look } from './Look';
import { Outline } from './Outline';
import { visiblePart } from './frames';

const SLICE_MS = 12; // work for this long, then let a tap through

/** `onMatch` gets 't' for the right photo, 'd0', 'd1'… for a decoy, and 'r0'… for another team's. */
export function PhotoScanner({ photo, paused, onMatch }: { photo: NonNullable<Stop['photo']>; paused?: boolean; onMatch: (id: string) => void }) {
  const candidates = useMemo(() => M.photoCandidates(photo), [photo]);
  const matcher = useMemo(() => new M.PhotoMatcher(photo.strictness), [photo.strictness]);
  const aspect = photo.target!.aspect;
  const ghost = photo.showGhost !== false ? photo.ghost : undefined;
  if (paused) matcher.reset();
  return (
    <Look height={360} restMs={60} paused={paused} onFrame={async (frame, box) => {
      const img = visiblePart(frame, box.w, box.h);
      const steps = M.scoreSteps(img, M.guideRect(img.width, img.height, aspect), candidates);
      let from = performance.now();
      for (;;) {
        const r = steps.next();
        if (r.done) {
          const m = matcher.push(r.value);
          if (m) onMatch(m.id);
          return;
        }
        if (performance.now() - from < SLICE_MS) continue;
        await new Promise((go) => setTimeout(go, 0));
        from = performance.now();
      }
    }}>
      {(box) => {
        const g = M.guideRect(box.w, box.h, aspect);
        return (
          <>
            <View style={[s.frame, { left: g.x, top: g.y, width: g.w, height: g.h }]}>{!!ghost && <Outline src={ghost} fit="stretch" />}</View>
            <Text style={s.words}>{ghost ? 'Line the outline up inside the frame and hold still' : 'Fit the photo inside the frame and hold still'}</Text>
          </>
        );
      }}
    </Look>
  );
}

const s = StyleSheet.create({
  frame: { position: 'absolute', borderWidth: 3, borderColor: '#fff', borderRadius: 10, overflow: 'hidden' },
  words: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 10, textAlign: 'center', color: '#fff', fontSize: 15, fontWeight: '600', backgroundColor: 'rgba(0,0,0,0.45)' },
});
