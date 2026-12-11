// Pick a picture for the hunt: upload one (shrunk here, stored on the hunt
// server for a server game) or paste a web address.
import { createContext, useContext, useRef, useState } from 'react';
import { storePicture, type PictureUpload } from '../shared/pictures';

/** Where pictures picked inside it are uploaded, instead of the open game (the Workshop sets it). */
export const PictureUploadTo = createContext<PictureUpload | undefined>(undefined);

export function PictureField({ label, value, onChange, maxSide = 1600, placeholder = 'https://…/photo.jpg', allowUrl = true, flex, onFile }: { flex?: string; onFile?: (f: File) => void; label: string; value?: string; onChange: (url: string | undefined) => void; maxSide?: number; placeholder?: string; allowUrl?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const uploadTo = useContext(PictureUploadTo);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const shown = value && /^(https:|data:image\/|\/api\/media\/)/.test(value) ? value : '';
  const pick = async (f: File | undefined) => {
    if (!f) return;
    onFile?.(f); // the original, before it's resized (which drops where it was taken)
    setBusy(true);
    setErr('');
    try {
      onChange(await storePicture(f, maxSide, uploadTo));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Couldn’t add that picture.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, ...(flex ? { flex } : {}) }}>
      <span className="small muted">{label}</span>
      <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
        {shown && <img src={shown} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)' }} />}
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <button type="button" className="ghost" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Uploading…' : shown ? 'Replace picture' : 'Upload picture'}</button>
        {shown && <button type="button" className="ghost" disabled={busy} onClick={() => onChange(undefined)}>Remove</button>}
        {allowUrl && <input className="fld sm" aria-label={`${label}: web address`} style={{ flex: '1 1 180px' }} value={shown.startsWith('data:') ? '' : shown} placeholder={shown.startsWith('data:') ? 'Saved on this device' : `or paste ${placeholder}`} onChange={(e) => onChange(e.target.value.trim() || undefined)} />}
      </div>
      {err && <span className="small" role="alert" style={{ color: 'var(--danger, #A33)' }}>{err}</span>}
    </div>
  );
}
