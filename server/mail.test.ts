import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendPasswordResetEmail } from './mail';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('Resend password delivery', () => {
  it('sends a plain-text and HTML reset link from the configured sender', async () => {
    vi.stubEnv('RESEND_API_KEY', 'test-key');
    vi.stubEnv('MAIL_FROM', 'Cluehunt <hello@example.com>');
    const fetchMock = vi.fn(async (_input: string, _init?: RequestInit) => new Response(JSON.stringify({ id: 'sent' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const link = 'https://hunt.example/account/reset?token=secret';
    await sendPasswordResetEmail('organiser@example.com', link);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.resend.com/emails');
    const request = fetchMock.mock.calls[0][1] as RequestInit;
    expect((request.headers as Record<string, string>).Authorization).toBe('Bearer test-key');
    expect(JSON.parse(String(request.body))).toMatchObject({
      from: 'Cluehunt <hello@example.com>',
      to: ['organiser@example.com'],
      text: expect.stringContaining(link),
      html: expect.stringContaining(link),
    });
  });
});
