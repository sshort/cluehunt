// Games Master → Event day: the day itself (hosts, date, hunt window, waves or one start, hunt length,
// when the top three are hidden). Not part of the hunt design, so changing it needs no publish: saving sends
// one 'day' event that every phone picks up, and it stays for the next run.
import { useEffect, useState } from 'react';
import * as E from '../shared/engine';
import { gm, liveHunt, useDB } from '../shared/store';
import { useUnsaved } from '../components/Unsaved';
import { Link } from 'react-router-dom';
import { useAppLinks } from '../components/OrgNav';
import { useOrgLinks } from '../play/GameRoutes';
import { GmPage } from './GmShell';

const LENGTHS = [45, 60, 90, 120];

/** Today as people write it on an invitation: "Wed 9 December". */
function today(now = new Date()) {
  return now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long' });
}

export function EventDayPage() {
  const db = useDB();
  const O = useOrgLinks();
  const { canBuild } = useAppLinks();
  const hunt = liveHunt(db);
  const saved = E.eventDay(hunt, db.events);
  const setByGm = db.events.some((e) => e.kind === 'day' && e.session === 'live');
  const [day, setDay] = useState<E.EventDay>(saved);
  const [note, setNote] = useState('');
  // Another organiser's change arrives by sync: take it, unless this form has unsaved edits.
  const savedKey = JSON.stringify(saved);
  const [base, setBase] = useState(savedKey);
  useEffect(() => {
    if (savedKey === base) return;
    setBase(savedKey);
    if (JSON.stringify(day) === base) setDay(saved);
  }, [savedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(E.cleanDay(day)) !== savedKey;
  useUnsaved(dirty);
  const set = (p: Partial<E.EventDay>) => { setDay((d) => ({ ...d, ...p })); setNote(''); };
  const save = () => {
    gm.setDay(day);
    setDay(E.cleanDay(day));
    setNote('Saved. Every phone has it within a few seconds.');
  };
  const windowOk = !!day.windowStart === !!day.windowEnd;
  const hideDefault = E.hideTopAt({ ...day, hideTopAfter: '' });

  const group = { gap: 8, paddingTop: 18, borderTop: '1px solid var(--line)' } as const;
  const hint = { marginTop: -2 } as const;
  return (
    <GmPage title="Event day">
      <div className="col" style={{ maxWidth: 780, margin: '0 auto', gap: 16, padding: '24px 20px' }}>
        <section className="card r16 col" style={{ gap: 18, padding: '22px 24px' }}>
          <div className="col" style={{ gap: 6 }}>
            <h2 style={{ fontSize: 18, fontWeight: 600 }}>Event day</h2>
            <span className="small muted" style={{ lineHeight: 1.5 }}>The day itself, not the hunt design: change any of it here at any time, without publishing. Every blank is fine; it just isn’t shown or used.{!setByGm && ' Until you save, these are the values written in the published hunt.'}</span>
          </div>

          <div className="col" style={group}>
            <h3 style={{ fontSize: 15, fontWeight: 600 }}>Who and when</h3>
            <div className="row wrap" style={{ gap: '14px 24px' }}>
              <label className="lbl" style={{ flex: '1 1 260px' }}>Hosts
                <input className="fld sm" value={day.hosts} placeholder="e.g. Sam & Alex" onChange={(e) => set({ hosts: e.target.value })} />
              </label>
              <label className="lbl" style={{ flex: '1 1 260px' }}>Date
                <span className="row" style={{ gap: 10 }}>
                  <input className="fld sm" value={day.date} placeholder="e.g. Sat 19 December" onChange={(e) => set({ date: e.target.value })} />
                  <button type="button" className="ghost" onClick={() => set({ date: today() })}>Today</button>
                </span>
              </label>
            </div>
            <span className="small muted" style={hint}>Shown as hosts · date · venue under the title when players join, and printed on join cards and the host script.</span>
          </div>

          <div className="col" style={group}>
            <h3 style={{ fontSize: 15, fontWeight: 600 }}>Hunt window</h3>
            <div className="row wrap" style={{ gap: '14px 24px', alignItems: 'flex-end' }}>
              <label className="lbl" style={{ flex: '0 1 180px' }}>Starts
                <input className="fld sm" type="time" value={day.windowStart} onChange={(e) => set({ windowStart: e.target.value })} />
              </label>
              <label className="lbl" style={{ flex: '0 1 180px' }}>Ends
                <input className="fld sm" type="time" value={day.windowEnd} onChange={(e) => set({ windowEnd: e.target.value })} />
              </label>
              {(day.windowStart || day.windowEnd) && <button type="button" className="ghost" onClick={() => set({ windowStart: '', windowEnd: '' })}>No window</button>}
            </div>
            {!windowOk && <span className="small err">Set both ends of the window, or neither.</span>}
            <span className="small muted" style={hint}>Optional: when the hunt is planned to run. It doesn’t stop the hunt: only <b>End hunt</b> on the Console does. Preview in the Builder checks the checkpoints fit in it, and it sets when the top three are hidden.</span>
          </div>

          <div className="col" style={group}>
            <h3 style={{ fontSize: 15, fontWeight: 600 }}>Starting</h3>
            <div className="col" role="radiogroup" aria-label="How teams start" style={{ gap: 8 }}>
              {([
                [false, 'Everyone together', 'One Start button on the Console. Anyone who joins after it starts straight away.'],
                [true, 'In waves', 'Put teams in waves on the Teams page, then start each wave from the Console: for a big group, or staggered starts.'],
              ] as const).map(([on, label, blurb]) => (
                <label key={label} className="row" style={{ gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                  <input type="radio" name="waves" checked={day.waves === on} onChange={() => set({ waves: on })} style={{ marginTop: 3, accentColor: 'var(--green)' }} />
                  <span className="col" style={{ gap: 1 }}><b style={{ fontSize: 14, fontWeight: 600 }}>{label}</b><span className="small muted">{blurb}</span></span>
                </label>
              ))}
            </div>
          </div>

          <div className="col" style={group}>
            <h3 style={{ fontSize: 15, fontWeight: 600 }}>Hunt length</h3>
            <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
              <input className="fld sm" type="number" min={0} max={1440} aria-label="Hunt length in minutes" style={{ width: 110 }} placeholder="No limit" value={day.timeLimitMin || ''} onChange={(e) => set({ timeLimitMin: Math.round(Math.min(Math.max(+e.target.value || 0, 0), 1440)) })} />
              <span className="small muted" style={{ marginRight: 8 }}>minutes</span>
              {LENGTHS.map((m) => <button key={m} type="button" className="mini" style={{ minWidth: 48 }} aria-pressed={day.timeLimitMin === m} onClick={() => set({ timeLimitMin: m })}>{m}</button>)}
              <button type="button" className="mini" aria-pressed={!day.timeLimitMin} onClick={() => set({ timeLimitMin: 0 })}>No limit</button>
            </div>
            <span className="small muted" style={hint}>Counts from {day.waves ? 'each wave’s start' : 'the start'}. Phones warn at 15 and 5 minutes left and say when time’s up. With no limit you can still send the warnings from the Console.</span>
          </div>

          <div className="col" style={group}>
            <h3 style={{ fontSize: 15, fontWeight: 600 }}>Hide the top three</h3>
            <div className="row wrap" style={{ gap: '14px 24px', alignItems: 'flex-end' }}>
              <label className="lbl" style={{ flex: '0 1 180px' }}>From
                <input className="fld sm" type="time" value={day.hideTopAfter} onChange={(e) => set({ hideTopAfter: e.target.value })} />
              </label>
              {day.hideTopAfter && <button type="button" className="ghost" onClick={() => set({ hideTopAfter: '' })}>Use the default</button>}
            </div>
            <span className="small muted" style={hint}>
              {day.hideTopAfter
                ? `The leaderboard hides the top three from ${day.hideTopAfter} until you press Reveal results.`
                : hideDefault
                  ? `Default: ${E.HIDE_BEFORE_END_MIN} minutes before the window ends (${hideDefault}), until you press Reveal results.`
                  : 'Default: never hidden. Set a window, or a time here, to keep the winners secret until the toast.'}
            </span>
          </div>

          <div className="row wrap" style={{ gap: 12, alignItems: 'center', paddingTop: 18, borderTop: '1px solid var(--line)' }}>
            <button className="primary-sm" disabled={!dirty || !windowOk} onClick={save}>Save</button>
            {dirty && <button className="ghost" onClick={() => { setDay(saved); setNote(''); }}>Undo changes</button>}
            {dirty ? <span className="small" style={{ color: 'var(--brass-text)' }}>Not saved yet</span> : note && <span className="small ok" role="status">{note}</span>}
            <span className="small muted" style={{ marginLeft: 'auto' }}>Kept when you start a new run.</span>
          </div>
        </section>
        {canBuild && <span className="small muted" style={{ lineHeight: 1.5 }}>Looking for the title, venue, prize, starter key, scoring or hints? They’re part of the hunt design, in <Link to={O.build('settings')}>Builder → Settings</Link>, and need publishing.</span>}
      </div>
    </GmPage>
  );
}
