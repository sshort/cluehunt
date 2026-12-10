// Downloads → Full preview / Download of a made puzzle's file: its data: URL becomes a Blob (opened as a
// blob: URL, which browsers allow, unlike a data: URL), with its pictures on this site put inside it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dataUrlBlob, selfContained } from './PrintableDownloads';

const svg = '<svg xmlns="http://www.w3.org/2000/svg"><image href="/api/media/m_1" width="10" height="10"/></svg>';

describe('a made puzzle file, opened or saved on its own', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads a data: URL, percent-encoded or base64', async () => {
    expect(await dataUrlBlob(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`).text()).toBe(svg);
    const b = dataUrlBlob(`data:image/png;base64,${Buffer.from('png!').toString('base64')}`);
    expect(b.type).toBe('image/png');
    expect(await b.text()).toBe('png!');
  });

  it('puts its pictures inside, so it shows without this site', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url === '/api/media/m_1' ? new Response(new Blob(['x'], { type: 'image/png' })) : new Response('', { status: 404 }))));
    vi.stubGlobal('FileReader', class {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      error = null;
      readAsDataURL(b: Blob) { void b.arrayBuffer().then((a) => { this.result = `data:${b.type};base64,${Buffer.from(a).toString('base64')}`; this.onload?.(); }); }
    });
    const text = await (await selfContained(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)).text();
    expect(text).toContain(`href="data:image/png;base64,${Buffer.from('x').toString('base64')}"`);
    expect(text).not.toContain('/api/media/');
  });
});
