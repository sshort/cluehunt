import { createHash, randomUUID } from 'node:crypto';

/** Resend delivery, following Selecta's verified-sender setup. `idempotencyKey` stops one message going twice. */
async function send(idempotencyKey: string, to: string, message: { subject: string; text: string; html: string }): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!key || !from) throw new Error('Resend is not configured (RESEND_API_KEY and MAIL_FROM).');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({
      from,
      to: [to],
      ...message,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null) as { name?: string; message?: string } | null;
    const reason = [detail?.name, detail?.message].filter(Boolean).join(': ');
    throw new Error(`Resend delivery failed (${response.status})${reason ? `: ${reason}` : ''}.`);
  }
}

const hash = (link: string) => createHash('sha256').update(link).digest('hex');
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function sendPasswordResetEmail(to: string, link: string): Promise<void> {
  return send(`cluehunt-reset-${hash(link)}`, to, {
    subject: 'Reset your Cluehunt organiser password',
    text: `Use this link to set a new Cluehunt organiser password. It expires in 30 minutes and can be used once.\n\n${link}\n\nIf you did not request this, you can ignore this email.`,
    html: `<p>Use this link to set a new Cluehunt organiser password. It expires in 30 minutes and can be used once.</p><p><a href="${link}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
  });
}

/** An invite to an organisation or a game. Names come from other people, so they're escaped. */
export function sendInviteEmail(to: string, link: string, inviter: string, place: string): Promise<void> {
  return send(`cluehunt-invite-${hash(link)}`, to, {
    subject: `${inviter} invited you to ${place} on Cluehunt`.replace(/\s+/g, ' ').slice(0, 200),
    text: `${inviter} invited you to help with ${place} on Cluehunt, for organising treasure hunts.\n\nThis link works once, for this email address, and lasts 7 days:\n\n${link}\n\nIf you weren't expecting this, you can ignore this email.`,
    html: `<p>${esc(inviter)} invited you to help with <b>${esc(place)}</b> on Cluehunt, for organising treasure hunts.</p><p><a href="${link}">Accept the invite</a></p><p>The link works once, for this email address, and lasts 7 days. If you weren’t expecting this, you can ignore this email.</p>`,
  });
}

/** A short plain message about something that has happened. */
export function sendNotice(to: string, subject: string, text: string): Promise<void> {
  return send(`cluehunt-notice-${randomUUID()}`, to, {
    subject: subject.replace(/\s+/g, ' ').slice(0, 200),
    text,
    html: text.split('\n\n').map((p) => `<p>${esc(p)}</p>`).join(''),
  });
}
