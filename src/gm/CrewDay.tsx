// Games Master → Setup / Pack up: the walk first (one item at a time, as on the
// Builder's route walk), with the whole list and its tools a tap away (?view=list).
import { Link, useSearchParams } from 'react-router-dom';
import { useOrgLinks } from '../play/GameRoutes';
import { SetupWalk, type WalkMode } from '../tools/SetupWalk';
import { GmPage, GmPhonePage } from './GmShell';
import { PrintStudio } from '../build/Print';
import { useOpenGame } from '../shared/store';
import { PackUp } from './PackUp';
import { SetupPlan } from './SetupPlan';

export function CrewDay({ mode }: { mode: WalkMode }) {
  const [params] = useSearchParams();
  if (params.get('view') === 'list') return mode === 'packup' ? <PackUp /> : <SetupPlan />;
  return <GmPhonePage title={mode === 'packup' ? 'Pack up' : 'Setup'}><SetupWalk mode={mode} /></GmPhonePage>;
}

/** Games Master → Print: the packs from the published hunt. The crew role gets no organiser pack. */
export function GmPrint() {
  const crew = useOpenGame().cloud?.role === 'crew';
  return <GmPage title="Print"><PrintStudio source="live" organiser={!crew} /></GmPage>;
}

/** The switch between the walk and the list with its tools. */
export function DayViews({ mode, view, note }: { mode: WalkMode; view: 'walk' | 'list'; note?: string }) {
  const O = useOrgLinks();
  const base = O.gm(mode === 'packup' ? 'pack-up' : 'setup');
  const pill = (on: boolean) => ({ flex: 1, textAlign: 'center' as const, padding: '8px 10px', borderRadius: 9, fontSize: 14, fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap' as const, background: on ? '#fff' : 'transparent', color: on ? 'var(--ink)' : 'var(--body)', boxShadow: on ? '0 1px 3px rgba(31,42,36,.12)' : 'none' });
  return (
    <nav aria-label="Walk or list" className="row" style={{ gap: 4, padding: 4, borderRadius: 12, background: '#E6E1D5', maxWidth: 420, width: '100%' }}>
      <Link to={base} aria-current={view === 'walk' ? 'page' : undefined} style={pill(view === 'walk')}>Walk</Link>
      <Link to={`${base}?view=list`} aria-current={view === 'list' ? 'page' : undefined} style={pill(view === 'list')}>List &amp; tools{note ? <span style={{ color: 'var(--error)' }}> · {note}</span> : ''}</Link>
    </nav>
  );
}
