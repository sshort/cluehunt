// The landing page at "/": two ways in. Guests continue or join a hunt;
// organisers sign in and open the Builder, the Games Master or the crew tools.
// It sits outside the organiser scope, so a guest opening "/" never loads an
// organiser's game on their phone.
import { Link } from 'react-router-dom';
import { useOrganiser } from './build/Games';
import { InfoLinks } from './Info';
import { IconQr } from './components/Icons';
import { InstallButton } from './components/InstallButton';
import { managesOrg, runsSite } from './components/OrgNav';
import { api } from './shared/api';
import { playPath } from './shared/slug';
import { useContinuable } from './shared/store';

export function Home() {
  const last = useContinuable();
  const { who, setWho } = useOrganiser();
  const signedIn = !!who && who !== 'offline';

  return (
    <div className="desk-main" style={{ maxWidth: 980, paddingTop: 48, gap: 28 }}>
      <header className="col" style={{ gap: 10 }}>
        <div className="eyebrow">CLUEHUNT</div>
        <h1 className="display" style={{ fontSize: 40, lineHeight: 1.05 }}>Treasure hunts you play on your phone</h1>
        <p className="muted" style={{ fontSize: 16, lineHeight: 1.5, maxWidth: 640 }}>
          Follow the clues, scan the codes hidden around the venue, solve the puzzles and race the other teams to the final prize.
        </p>
      </header>

      <div className="home-grid">
        <section className="card r16" style={{ gap: 12 }}>
          <h2 style={{ fontSize: 20, fontWeight: 600 }}>Playing</h2>
          <p className="muted" style={{ fontSize: 14, lineHeight: 1.5 }}>
            Use the link or QR code on your invitation or table card. If you don’t have one, type your team code.
          </p>
          {last && (
            <Link to={playPath(last.slug, 'clue')} className="btn big">Continue {last.title}</Link>
          )}
          <Link to="/play/join" className={last ? 'btn big outline' : 'btn big'}>
            <IconQr size={20} /> Join a hunt
          </Link>
          <InstallButton label="Install the player app" />
        </section>

        <section className="card r16" style={{ gap: 12 }}>
          <h2 style={{ fontSize: 20, fontWeight: 600 }}>Organising</h2>
          {signedIn ? (
            <p className="muted" style={{ fontSize: 14, lineHeight: 1.5 }}>
              Signed in as <b style={{ color: 'var(--ink)' }}>{who.name || who.email}</b>.{' '}
              <button className="mini" onClick={() => void api.logout().catch(() => {}).then(() => setWho(null))}>Sign out</button>
            </p>
          ) : (
            <p className="muted" style={{ fontSize: 14, lineHeight: 1.5 }}>
              Build a hunt, then set it up, run it and pack it up on the day. Both ask you to sign in; you need an invite, or an account from the site administrator.
            </p>
          )}
          <nav className="col" aria-label="Organiser tools" style={{ gap: 0 }}>
            <ToolLink to="/build" name="Builder" note="Write and publish the hunt" />
            <ToolLink to="/gm" name="Games Master" note="Set up, run and pack up on the day" />
            {signedIn && <>
              <ToolLink to="/workshop" name="Workshop" note="Puzzles to keep and use in any hunt" />
              <ToolLink to="/account/security" name="Account" note="Your password and sign-in" />
              {managesOrg(who) && <ToolLink to="/account/organisation" name="Organisation" note="People, invites and data" />}
              {runsSite(who) && <ToolLink to="/account/admin" name="Site settings" note="Accounts and shared messages" />}
            </>}
          </nav>
          {who === 'offline' && <span className="small muted">Can’t reach the hunt server right now.</span>}
        </section>
      </div>
      <InfoLinks />
    </div>
  );
}

function ToolLink({ to, name, note }: { to: string; name: string; note: string }) {
  return (
    <Link to={to} className="screen">
      <b style={{ fontWeight: 600 }}>{name}</b>
      <span className="muted small" style={{ textAlign: 'right' }}>{note}</span>
    </Link>
  );
}
