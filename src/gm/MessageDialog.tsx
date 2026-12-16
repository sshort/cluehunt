import { useEffect, useRef, useState } from 'react';
import * as E from '../shared/engine';
import type { QuickMessage } from '../shared/types';
import { standardMessagesFor } from '../shared/messages';
import { useSiteMessages } from '../shared/siteMessages';

/** Ready-made messages as buttons. Picking one fills the text box, where it can still be edited. */
export function QuickPicks({ title, messages, ctx, onPick }: { title: string; messages: QuickMessage[]; ctx: { team?: string; stop?: string }; onPick: (text: string) => void }) {
  if (messages.length === 0) return null;
  return (
    <div className="row wrap" style={{ gap: 6 }} role="group" aria-label={title}>
      <span className="small muted" style={{ width: '100%' }}>{title}</span>
      {messages.map((m) => (
        <button key={m.id} type="button" className="chip" title={E.fillMessage(m.text, ctx)} onClick={() => onPick(E.fillMessage(m.text, ctx))}>{m.label}</button>
      ))}
    </div>
  );
}

/** Message one team: pick a ready-made message (placeholders filled for this team) or write your own. */
export function MessageDialog({ team, stop, helpText, messages, onSend, onClose }: { team: string; stop?: string; helpText?: string; messages: QuickMessage[]; onSend: (text: string) => void; onClose: () => void }) {
  const site = useSiteMessages();
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const ctx = { team, stop };
  const left = E.unfilledPlaceholders(text, ctx);
  const send = () => {
    if (!text.trim()) return;
    onSend(text.trim());
    ref.current?.close();
  };
  return (
    <dialog ref={ref} className="install-dialog" style={{ width: 'min(520px, calc(100vw - 32px))', maxWidth: 'none' }} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="col" style={{ gap: 12 }}>
        <div className="col" style={{ gap: 2 }}>
          <h2 style={{ fontSize: 17, fontWeight: 600 }}>Message to {team}</h2>
          <span className="small muted">{stop ? `At ${stop}. ` : ''}Every phone in the team sees it as a pop-up.</span>
        </div>
        {helpText && <div className="note" style={{ background: 'var(--error-bg)', color: 'var(--error)' }}>They asked: “{helpText}”</div>}
        <QuickPicks title="Standard replies" messages={standardMessagesFor('team', site.standard)} ctx={ctx} onPick={(t) => { setText(t); box.current?.focus(); }} />
        <QuickPicks title="This game" messages={messages} ctx={ctx} onPick={(t) => { setText(t); box.current?.focus(); }} />
        <label className="lbl small">Message
          <textarea ref={box} className="fld" rows={3} value={text} placeholder="Pick a message above or write your own" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && send()} style={{ fontWeight: 400, fontSize: 14, height: 'auto', padding: '10px 12px' }} />
        </label>
        {left.length > 0 && <span className="small" style={{ color: 'var(--brass-text)' }}>{left.map((k) => `{${k}}`).join(' and ')} can’t be filled here; edit it before sending.</span>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="ghost" onClick={() => ref.current?.close()}>Cancel</button>
          <button type="button" className="primary-sm" disabled={!text.trim()} onClick={send}>Send</button>
        </div>
      </div>
    </dialog>
  );
}
