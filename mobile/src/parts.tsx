// Pieces the playing screens share.
import { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import type { Play } from './core/play';
import { SITE } from './game';
import { clueSteps, E, type Stop } from './shared';
import { fx } from './sound';
import { Button, Field, H2, Notice, P, Row, Small, useColours } from './ui';

/** "Step 2 of 2: Answer the question", with the finished steps ticked. */
export function Steps({ steps }: { steps: ReturnType<typeof clueSteps> }) {
  const c = useColours();
  const now = steps.findIndex((s) => !s.isDone);
  return (
    <>
      {steps.map((s, i) => (
        <Row key={s.id}>
          <Text style={{ width: 26, height: 26, lineHeight: 26, borderRadius: 13, overflow: 'hidden', textAlign: 'center', fontWeight: '600', color: s.isDone || i === now ? c.onGreen : c.body, backgroundColor: s.isDone || i === now ? c.green : c.border }}>{s.isDone ? '✓' : i + 1}</Text>
          <P style={{ flex: 1, fontWeight: i === now ? '600' : '400' }}>{i === now ? `Step ${i + 1} of ${steps.length}: ` : ''}{s.isDone ? s.done : s.todo}</P>
        </Row>
      ))}
    </>
  );
}

/** Clue text, with its web links ready to tap. */
export function ClueText({ text }: { text: string }) {
  const c = useColours();
  return (
    <P style={{ fontSize: 17, lineHeight: 26 }}>
      {text.split(/(https:\/\/[^\s]+)/g).map((part, i) => part.startsWith('https://')
        ? <Text key={i} accessibilityRole="link" style={{ color: c.green, textDecorationLine: 'underline' }} onPress={() => void Linking.openURL(part)}>{part}</Text>
        : part)}
    </P>
  );
}

/** The checkpoint's question. */
export function AnswerBox({ play, stop, blocked, onSolved }: { play: Play; stop: Stop; blocked?: boolean; onSolved: () => void }) {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const a = stop.answer!;
  const check = () => {
    if (!input.trim()) return;
    const r = play.answer(input);
    fx(r.kind === 'solved' ? 'fanfare' : 'fail');
    if (r.kind === 'solved') return onSolved();
    const cost = play.hunt?.scoring.wrongPenalty;
    setError(r.kind === 'wrong' ? `Not quite${cost ? ` (−${cost} pts)` : ''}. Try again.` : r.reason ?? 'Find the spot first: scan its code.');
  };
  return (
    <View style={{ gap: 10 }}>
      <Field label={a.prompt} value={input} onChangeText={(t) => { setInput(t); setError(''); }} placeholder={a.match === 'any' ? 'Your answer' : 'Digit or word'} maxLength={a.match === 'any' ? 500 : undefined}
        keyboardType={a.match === 'number' ? 'numbers-and-punctuation' : 'default'} returnKeyType="done" onSubmitEditing={check} />
      <Button title={a.match === 'any' ? 'Send' : 'Check'} disabled={!input.trim() || blocked} onPress={check} />
      {!!error && <Notice kind="error">{error}</Notice>}
    </View>
  );
}

/** How to carry on from another phone. */
export function RejoinCode({ code }: { code?: string }) {
  if (!code) return null;
  return <Small selectable>{code.startsWith('SOLO') ? 'Changing phone? Join again with the same name and the starter key, and you carry on where you left off.' : `Changing phone? Carry on with your team code ${code}.`}</Small>;
}

/** Calm "not open" card for a phase outside its times. */
export function PhaseClosed({ block, now }: { block: E.PhaseBlock; now: number }) {
  const left = block.opensAt === null ? null : block.opensAt - now;
  const opens = left === null ? '' : left < 60_000 ? 'Opening any moment' : left < 3_600_000 ? `Opens in ${Math.ceil(left / 60_000)} min` : `Opens in ${Math.floor(left / 3_600_000)} h ${Math.floor((left % 3_600_000) / 60_000)} min`;
  return <Notice><H2>{block.title}</H2><P>{block.message}</P>{!!opens && <Small>{opens}</Small>}</Notice>;
}

/** Something this version of the app can't do yet: say so, and where it can be done. */
export function OnWebsite({ play, what }: { play: Play; what: string }) {
  const code = play.me?.team.code ?? '';
  const solo = code.startsWith('SOLO');
  return (
    <Notice>
      <H2>Play this one on the website</H2>
      <P>
        This trial app doesn’t have {what} yet. Carry on in your web browser: {solo ? 'join with the same name and the starter key (this app is then signed out)' : 'join with your team code, and your team’s progress comes too'}.
      </P>
      <Button small kind="outline" title="Open the website" onPress={() => void Linking.openURL(`${SITE}/g/${play.slug}/join${code && !solo ? `?team=${encodeURIComponent(code)}` : ''}`)} />
    </Notice>
  );
}

/** What a scanned or typed code did, in words. */
export function describe(r: E.CodeResult): { ok: boolean; title: string; text: string } {
  switch (r.kind) {
    case 'solved': return { ok: true, title: `Found: ${r.stop.name}`, text: 'Checkpoint solved!' };
    case 'found': return { ok: true, title: `Found: ${r.stop.name}`, text: r.stop.type === 'Lockbox' ? 'Now open the cryptex.' : 'That’s this step done. Next: answer a question.' };
    case 'challenge': return { ok: true, title: `Found: ${r.stop.name}`, text: `One more step: solve the puzzle (${r.stop.challenge!.title}) to carry on.` };
    case 'closed': return { ok: false, title: r.block.title, text: r.block.message };
    case 'already': return { ok: false, title: 'Already found', text: `You’ve already solved ${r.stop.name}. Follow your current clue.` };
    case 'later': return { ok: false, title: 'Not yet', text: 'That one’s for a later checkpoint. Keep following your current clue.' };
    case 'blocked': return { ok: false, title: 'Hold on', text: r.reason };
    default: return { ok: false, title: 'Unknown code', text: 'We don’t recognise that code. Check the letters printed beside it.' };
  }
}

/** The screen a successful code leads to. */
export const screenAfter = (r: E.CodeResult) => r.kind === 'challenge' ? 'challenge' : r.kind === 'solved' ? 'done' : r.kind === 'found' && r.stop.type === 'Lockbox' ? 'finale' : 'clue';
