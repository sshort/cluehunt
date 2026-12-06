import { useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { appFor, appTitle, IOS_PLAY_NOTE, manualSteps, offersInstall, platform, useInstall } from '../shared/install';
import { IconInstall } from './Icons';

/**
 * Install the app this page belongs to (Player, Builder or Games Master).
 * Hidden when already running as the installed app. Where the browser has no
 * install prompt (iPhone/iPad, Safari, Firefox), it explains the menu steps.
 */
export function InstallButton({ className = 'ghost', label }: { className?: string; label?: string }) {
  const { state, install } = useInstall();
  const app = appFor(useLocation().pathname);
  const dialog = useRef<HTMLDialogElement>(null);
  if (!offersInstall(app, state)) return null;

  const onClick = async () => {
    if (state === 'prompt') await install();
    else dialog.current?.showModal();
  };
  const p = platform();

  return (
    <>
      <button type="button" className={className} onClick={onClick} title={`Install ${appTitle(app)} as an app on this device`}>
        <IconInstall size={18} />
        {label ?? 'Install app'}
      </button>
      <dialog ref={dialog} className="install-dialog" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <div className="col" style={{ gap: 12 }}>
          <div className="row" style={{ gap: 12 }}>
            <img src={`/icons/${app}-192.png`} alt="" width={48} height={48} style={{ borderRadius: 12 }} />
            <div className="col" style={{ gap: 2 }}>
              <h2 style={{ fontSize: 17, fontWeight: 600 }}>Install {appTitle(app)}</h2>
              <span className="small muted">Opens full screen from your {p === 'ios' || p === 'android' ? 'home screen' : 'dock or desktop'}, and keeps working in poor signal.</span>
            </div>
          </div>
          <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.6, fontSize: 14 }}>
            {manualSteps(p).map((s) => <li key={s}>{s}</li>)}
          </ol>
          {p === 'ios' && app === 'play' && <p className="small" style={{ lineHeight: 1.45 }}>{IOS_PLAY_NOTE}</p>}
          {p === 'ios' && <p className="small muted">Works in Safari, and in Chrome on iOS 16.4 or later.</p>}
          <form method="dialog" className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="primary-sm">OK</button>
          </form>
        </div>
      </dialog>
    </>
  );
}
