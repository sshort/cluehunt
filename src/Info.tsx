// Help, About and Privacy: public pages for players and organisers alike, so they never show the
// organisers' bar or load a game. The privacy notice follows Selecta's; what it says must stay true
// of the code, so change it when what's stored, shared or deleted changes.
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { api } from './shared/api';
import { DEFAULT_PRIVACY, type PrivacySettings } from './shared/privacy';
import { BUILT, COMMIT, VERSION } from './shared/version';

/** The links at the foot of the home page and the player's About tab, with the version. */
export function InfoLinks() {
  return (
    <nav className="info-links small" aria-label="About Cluehunt">
      <Link to="/help">Help</Link><Link to="/support">Support</Link><Link to="/about">About Cluehunt</Link><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link>
      <span className="muted">Version {VERSION}</span>
    </nav>
  );
}

/** Just above the button that joins a hunt: using it agrees to the terms. */
export function AgreeTerms() {
  return <span className="small muted" style={{ textAlign: 'center', lineHeight: 1.45 }}>By joining you agree to the <a href="/terms" target="_blank" rel="noopener">terms of use</a>: be kind, and keep names and messages clean.</span>;
}

/** Beside a form that asks for someone's details. A new tab, so what they've typed stays. */
export function PrivacyLink() {
  return <a className="small muted" style={{ alignSelf: 'center' }} href="/privacy" target="_blank" rel="noopener">Privacy: how we use your details</a>;
}

function InfoPage({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  const nav = useNavigate();
  // Opened from inside the app: back to where they were. From a link of its own: the home page.
  const [inside] = useState(() => Number(window.history.state?.idx) > 0);
  return (
    <main className="desk-main info-page">
      <div className="spread wrap" style={{ gap: 10 }}>
        {inside ? <button type="button" className="mini" onClick={() => nav(-1)}>← Back</button> : <Link to="/" className="mini">← Cluehunt home</Link>}
        <nav className="info-links small" aria-label="About Cluehunt" style={{ margin: 0 }}>
          {/* Replaced, so Back still leaves these pages. */}
          <NavLink replace to="/help">Help</NavLink><NavLink replace to="/support">Support</NavLink><NavLink replace to="/about">About</NavLink><NavLink replace to="/terms">Terms</NavLink><NavLink replace to="/privacy">Privacy</NavLink>
        </nav>
      </div>
      <header className="col" style={{ gap: 6 }}>
        <div className="eyebrow">{eyebrow}</div>
        <h1 className="display" style={{ fontSize: 34, lineHeight: 1.1 }}>{title}</h1>
      </header>
      {children}
    </main>
  );
}

/** Who runs the site; blank while loading, if it can't be reached, or until it's filled in. */
function useOperator(): PrivacySettings {
  const [p, setP] = useState(DEFAULT_PRIVACY);
  useEffect(() => { api.sitePrivacy().then(setP, () => undefined); }, []);
  return p;
}

const mail = (p: PrivacySettings) => <a href={`mailto:${p.contactEmail}`}>{p.contactEmail}</a>;

export function HelpPage() {
  const site = useOperator();
  return (
    <InfoPage eyebrow="HELP" title="How Cluehunt works">
      <section className="card r16">
        <h2>Playing a hunt</h2>
        <h3>Join</h3>
        <p>Open the link or scan the QR code on your invitation or table card. Type your name, and your team code or starter key if you were given one. Join while you have signal.</p>
        <h3>Find each checkpoint</h3>
        <p>Read the clue and go where it leads. The clue page says what to do when you get there: scan a QR code, tap an NFC tag, use the camera, play a mini-game or see a member of staff. If a code won’t scan, type the letters printed under it.</p>
        <h3>Stuck?</h3>
        <p>If your hunt has hints, they’re under the clue. Some cost points, and it says how many first. You can also send the Games Master a message from the clue page.</p>
        <h3>The camera or location won’t work</h3>
        <p>Your phone asks before a hunt can use them. If you said no, allow them for this site in your browser’s settings, then reload the page.</p>
        <h3>No signal</h3>
        <p>Keep playing. What you find is saved on your phone and sent when you’re back in signal.</p>
        <h3>A new phone, or a flat battery</h3>
        <p>Open the same join link on another phone and choose to carry on where you left off, with your team code. Playing solo? Join again with the same name.</p>
      </section>
      <section className="card r16">
        <h2>Organising a hunt</h2>
        <p>You need an account: ask someone who already organises hunts here to invite you.</p>
        <ol>
          <li><b>Write it</b> in the <Link to="/build">Builder</Link>. Add checkpoints, and for each one its clue, how players arrive, and what they do there. <b>Issues</b> lists anything still missing.</li>
          <li><b>Try it</b> with <b>Preview</b>. Only you see it.</li>
          <li><b>Publish</b>. Players see your changes only when you publish them.</li>
          <li><b>Print</b> the checkpoint cards and team cards.</li>
          <li><b>Set up</b> on the day in the <Link to="/gm">Games Master</Link>. <b>Setup</b> lists what goes where, and <b>Test run</b> lets you walk round and try everything first.</li>
          <li><b>Run it</b> from the <b>Console</b>: start the hunt, watch teams, answer messages and unlock a checkpoint for anyone who’s stuck.</li>
          <li><b>Pack up</b> lists what to collect at the end.</li>
        </ol>
        <p>Forgotten your password? <Link to="/account/forgot">Set a new one</Link>.</p>
      </section>
      <section className="card r16">
        <h2>Still need help?</h2>
        <p>During a hunt, message its Games Master.{site.contactEmail ? <> For anything else, email {site.operatorName} at {mail(site)}, and say which version you have: {VERSION}.</> : ' For anything else, ask the person who invited you.'}</p>
      </section>
    </InfoPage>
  );
}

export function SupportPage() {
  const site = useOperator();
  return (
    <InfoPage eyebrow="SUPPORT" title="Get help">
      <section className="card r16">
        <h2>Contact us</h2>
        {site.contactEmail
          ? <p>Email {site.operatorName} at {mail(site)}. Say which hunt it’s about, which phone you have, and which version: the app shows its own under About, and this website is {VERSION}.</p>
          : <p>Ask the person who invited you to the hunt.</p>}
        <p>Playing right now? The hunt’s Games Master is quickest: message them from the clue page.</p>
      </section>
      <section className="card r16">
        <h2>Report a problem</h2>
        <p>Seen a name or a message that shouldn’t be there, or is someone spoiling the hunt? While you’re playing, open <b>About</b> and choose <b>Report a problem</b>. The Games Master and whoever runs this site both see it, and can remove the player.</p>
      </section>
      <section className="card r16">
        <h2>Delete your details</h2>
        <p>Open <b>About</b> in your hunt and choose <b>Delete my details</b>. Your name, messages and locations go straight away. {site.contactEmail ? 'If you’ve already left the hunt, or played it some time ago, email us instead.' : 'If you’ve already left the hunt, ask the person who invited you.'} The <Link to="/privacy">privacy notice</Link> says what we keep.</p>
      </section>
      <section className="card r16">
        <h2>Just want to try it?</h2>
        <p>The demo hunt is always open, and you can play it all from a chair. On <Link to="/play/join">Join a hunt</Link>, type <b>DEMO</b>.</p>
      </section>
      <section className="card r16">
        <h2>How it works</h2>
        <p>The <Link to="/help">Help page</Link> covers playing a hunt, the camera and location, no signal and changing phones.</p>
      </section>
    </InfoPage>
  );
}

export function TermsPage() {
  const site = useOperator();
  return (
    <InfoPage eyebrow="FAIR PLAY" title="Terms of use">
      <section className="card r16">
        <p>These cover the Cluehunt website and the Cluehunt phone app, run by {site.operatorName || 'the people who invited you'}. By joining a hunt, or organising one, you agree to them. If you’re under 18, check with a parent or guardian first.</p>

        <h2>Names and messages</h2>
        <p>Other players can see the name you pick, and the Games Master reads your messages. Don’t use either to post anything that:</p>
        <ul>
          <li>is abusive, threatening, hateful or sexual, or bullies anyone;</li>
          <li>pretends to be somebody else;</li>
          <li>gives away anyone’s private details, such as a full name, address or phone number;</li>
          <li>is against the law.</li>
        </ul>
        <p>We don’t put up with any of it. Offensive words are blocked or starred out, and the Games Master or whoever runs this site can remove the player. You can report a problem from the hunt’s About tab.</p>

        <h2>Play safely</h2>
        <p>Look where you’re going, not at your phone. Stay on paths, keep off private land and watch out for traffic and water. Distances and directions come from GPS and can be wrong, so trust your eyes first. Children should play with an adult.</p>

        <h2>If you organise a hunt</h2>
        <p>You’re responsible for your hunt: that its clues and pictures are yours to use, that the places it sends people are safe and you’re allowed to use them, and that you look after your players’ details. The rules about names and messages cover what you write too.</p>

        <h2>What we can’t promise</h2>
        <p>Cluehunt is free and we do our best to keep it working, but it may have faults or be unavailable. Don’t rely on it in an emergency. Nothing here takes away rights the law gives you.</p>

        <h2>Changes</h2>
        <p>If these terms change, this page changes too. They were last changed on 2 January 2027. {site.contactEmail ? <>Questions? Email {mail(site)}.</> : 'Questions? Ask the person who invited you.'} The <Link to="/privacy">privacy notice</Link> says how we use your details.</p>
      </section>
    </InfoPage>
  );
}

export function AboutPage() {
  const site = useOperator();
  const built = new Date(`${BUILT}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <InfoPage eyebrow="ABOUT" title="Cluehunt">
      <section className="card r16">
        <p>Treasure hunts you play on your phone. Follow the clues, find the checkpoints, solve the puzzles and race the other teams to the final prize.</p>
        <dl className="info-facts">
          <dt>Version</dt><dd>{VERSION}</dd>
          <dt>Built</dt><dd>{built}{COMMIT && <span className="muted"> · {COMMIT}</span>}</dd>
          {site.operatorName && <><dt>Run by</dt><dd>{site.operatorName}</dd></>}
          {site.contactEmail && <><dt>Contact</dt><dd>{mail(site)}</dd></>}
        </dl>
      </section>
      <section className="card r16">
        <h2>Thanks to</h2>
        <p>Maps for organisers come from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, MapTiler and Esri. Camera checkpoints use MediaPipe and MobileNet, from Google. The lettering is Fraunces, Inter and JetBrains Mono.</p>
      </section>
    </InfoPage>
  );
}

export function PrivacyPage() {
  const site = useOperator();
  return (
    <InfoPage eyebrow="JUST BETWEEN US" title="A short privacy note.">
      <section className="card r16">
        <p>This covers the Cluehunt website and the Cluehunt app for iPhone and Android. They’re run by {site.operatorName || 'the people who invited you'}, to make and play treasure hunts.</p>

        <h2>What we keep</h2>
        <p><b>If you’re playing:</b> the name you type, your team, and how your hunt goes: what you found and when, the answers you tried, the hints you used, your score, any messages you send the Games Master, and any problem you report. You don’t need an account and we don’t ask for your email address.</p>
        <p><b>If you’re organising:</b> your name, email address and sign-in details (your password is stored scrambled, so nobody can read it), the hunts and pictures you make, and a record of the changes you make to hunts and accounts.</p>
        <p>We use these to run the hunts, show scores and let organisers sign in. There are no adverts and no visitor tracking.</p>

        <h2>Your location and camera</h2>
        <p>Your phone asks you before a hunt can use either.</p>
        <p>The hot or cold meter and the radar use your location to work out how far away the checkpoint is, and in which direction, and we save that. Some hunts also share where each team is with the Games Master, about once a minute while the hunt is open on your phone. If yours does, it says so before you join.</p>
        <p>In the phone app you can say no to the camera or location and still play, by typing codes and using the clues and hints. The website asks you to allow the ones a hunt needs before you join.</p>
        <p>What your camera sees is checked on your phone. It isn’t sent to us or kept.</p>

        <h2>What’s stored on your phone</h2>
        <p>The app or your browser keeps the hunt, your place in it and your settings, so it works without signal. Leaving the hunt clears your place in it, and deleting the app clears everything it kept.</p>
        <p>On the website, organisers also get a cookie that keeps them signed in for up to 30 days.</p>

        <h2>The phone app</h2>
        <p>The app has no adverts, no tracking and no cookies. Photos and places are recognised by software inside the app, so nothing is sent away to do it. If your phone is set to share crash reports with app makers, Apple or Google may pass us ones that don’t say who you are.</p>

        <h2>Who can see it</h2>
        <p>Everyone in your hunt can see player names, teams and scores. Your team shares its progress. The hunt’s organisers can also see your messages, any shared locations and any problem you report. Whoever runs this site can reach what’s stored, to keep it working and to help organisers.</p>

        <h2>Hosting and other services</h2>
        <p>What your phone sends us is encrypted on the way. We don’t sell it or pass it on, except to the services that run Cluehunt. Hetzner hosts the site. Resend sends organisers’ invitations and sign-in emails, and processes their email addresses and the message contents, including in the United States.</p>
        <p>Google supplies the website’s lettering, so it receives your internet address when a page loads. Maps in the organisers’ pages come from OpenStreetMap, MapTiler and Esri, which receive the organiser’s internet address and the places they look at. If an organiser used a picture from another website, your phone fetches it from there.</p>

        <h2>When we remove it</h2>
        <p>You can delete your own name, messages and locations at any time while you’re playing: open About in the hunt and choose Delete my details. Your team keeps its score.</p>
        <p>When an organiser starts a hunt afresh, messages and locations from the last run are cleared, and its names and scores are kept as past results. A deleted hunt goes for good after 30 days, with its results. The record of organisers’ changes is kept for 12 months. Youth groups can have players’ names, messages and locations erased automatically once a hunt is over. Problems you report are deleted after 90 days at most. Anyone who plays the demo hunt is forgotten within two days. Backups may keep a copy for a while after that.</p>
        <p style={{ whiteSpace: 'pre-line' }}>{site.deletionNote}</p>

        <h2>Want a copy, or your details removed?</h2>
        <p>{site.contactEmail ? <>Email {site.operatorName} at {mail(site)}.</> : 'Ask the person who invited you to the hunt.'} Say which hunt it was and the name you played under. Parents can ask for their children.</p>
      </section>
    </InfoPage>
  );
}
