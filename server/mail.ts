import { createHash } from 'node:crypto';

/** Resend delivery, following Selecta's verified-sender setup. */
export async function sendPasswordResetEmail(to: string, link: string): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!key || !from) throw new Error('Resend is not configured (RESEND_API_KEY and MAIL_FROM).');
  const idempotency = createHash('sha256').update(link).digest('hex');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `cluehunt-reset-${idempotency}`,
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: 'Reset your Cluehunt organiser password',
      text: `Use this link to set a new Cluehunt organiser password. It expires in 30 minutes and can be used once.\n\n${link}\n\nIf you did not request this, you can ignore this email.`,
      html: `<p>Use this link to set a new Cluehunt organiser password. It expires in 30 minutes and can be used once.</p><p><a href="${link}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null) as { name?: string; message?: string } | null;
    const reason = [detail?.name, detail?.message].filter(Boolean).join(': ');
    throw new Error(`Resend delivery failed (${response.status})${reason ? `: ${reason}` : ''}.`);
  }
}
