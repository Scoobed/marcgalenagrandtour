import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareLocalTurnImages } from '../src/scripts/turn-map-images';
import { initializeTurnMapViewer } from '../src/scripts/turn-map-viewer';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const image = (decode = vi.fn().mockResolvedValue(undefined)) => {
  const element = document.createElement('img');
  element.dataset.screenTurnSrc = '/turn-maps/demo/step-01.svg';
  element.decode = decode;
  return element;
};

describe('shared local turn-map preparation', () => {
  it('decodes only the supplied images and clears its timeout', async () => {
    vi.useFakeTimers();
    const selected = image(),
      other = image();
    await prepareLocalTurnImages([selected], 'screenTurnSrc');
    expect(selected.getAttribute('src')).toBe(selected.dataset.screenTurnSrc);
    expect(selected.decode).toHaveBeenCalledOnce();
    expect(other.hasAttribute('src')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('does not reset already decoded images but retries previously broken images', async () => {
    const cached = image();
    cached.src = cached.dataset.screenTurnSrc!;
    Object.defineProperties(cached, {
      complete: { value: true },
      naturalWidth: { value: 600 },
    });
    const setter = vi.spyOn(cached, 'src', 'set');
    await prepareLocalTurnImages([cached], 'screenTurnSrc');
    expect(setter).not.toHaveBeenCalled();
    const broken = image();
    broken.src = broken.dataset.screenTurnSrc!;
    Object.defineProperties(broken, {
      complete: { value: true },
      naturalWidth: { value: 0 },
    });
    const retry = vi.spyOn(broken, 'src', 'set');
    await prepareLocalTurnImages([broken], 'screenTurnSrc');
    expect(retry).toHaveBeenCalledOnce();
  });
  it('bounds loading time and propagates missing-source or decode failures', async () => {
    vi.useFakeTimers();
    const pending = image(
      vi.fn().mockImplementation(() => new Promise<void>(() => {})),
    );
    const result = expect(
      prepareLocalTurnImages([pending], 'screenTurnSrc'),
    ).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(20000);
    await result;
    expect(vi.getTimerCount()).toBe(0);
    const missing = image();
    delete missing.dataset.screenTurnSrc;
    await expect(
      prepareLocalTurnImages([missing], 'screenTurnSrc'),
    ).rejects.toThrow('Missing local');
    await expect(
      prepareLocalTurnImages(
        [image(vi.fn().mockRejectedValue(new Error('decode failed')))],
        'screenTurnSrc',
      ),
    ).rejects.toThrow('decode failed');
    expect(vi.getTimerCount()).toBe(0);
  });
});

function fixture() {
  const root = document.createElement('div');
  root.innerHTML = `<div data-turn-viewer>
    <button data-toggle-turn-viewer aria-expanded="false">View turn-by-turn maps</button>
    <section data-turn-viewer-panel hidden>
      <select data-turn-viewer-route><option value="a">Route A</option><option value="b">Route B</option></select>
      <p data-turn-viewer-status></p><button data-retry-turn-viewer hidden>Retry</button>
      <article data-screen-turn-card data-screen-turn-route="a"><img data-screen-turn-src="/turn-maps/demo/a.svg"></article>
      <article data-screen-turn-card data-screen-turn-route="b"><img data-screen-turn-src="/turn-maps/demo/b.svg"></article>
    </section></div>`;
  return {
    root,
    toggle: root.querySelector<HTMLButtonElement>('[data-toggle-turn-viewer]')!,
    panel: root.querySelector<HTMLElement>('[data-turn-viewer-panel]')!,
    select: root.querySelector<HTMLSelectElement>('select')!,
    viewer: root.querySelector<HTMLElement>('[data-turn-viewer]')!,
    images: Array.from(root.querySelectorAll('img')),
  };
}

describe('viewer state isolation', () => {
  it('does not let a previous route failure overwrite a newly selected route', async () => {
    const f = fixture();
    let reject!: (error: Error) => void;
    f.images[0]!.decode = () =>
      new Promise<void>((_, r) => {
        reject = r;
      });
    f.images[1]!.decode = vi.fn().mockResolvedValue(undefined);
    const cleanup = initializeTurnMapViewer(f.root);
    try {
      f.toggle.click();
      expect(f.viewer.dataset.state).toBe('loading');
      f.select.value = 'b';
      f.select.dispatchEvent(new Event('change'));
      await vi.waitFor(() => expect(f.viewer.dataset.state).toBe('ready'));
      reject(new Error('old route failed'));
      await new Promise((r) => setTimeout(r, 0));
      expect(f.viewer.dataset.state).toBe('ready');
      expect(f.select.value).toBe('b');
      expect(
        f.root.querySelector<HTMLElement>('[data-retry-turn-viewer]')!.hidden,
      ).toBe(true);
    } finally {
      cleanup();
    }
  });
  it('keeps the panel closed if an earlier image request finishes after closing', async () => {
    const f = fixture();
    let done!: () => void;
    f.images[0]!.decode = () =>
      new Promise<void>((r) => {
        done = r;
      });
    f.images[1]!.decode = vi.fn().mockResolvedValue(undefined);
    const cleanup = initializeTurnMapViewer(f.root);
    try {
      f.toggle.click();
      f.toggle.click();
      done();
      await new Promise((r) => setTimeout(r, 0));
      expect(f.panel.hidden).toBe(true);
      expect(f.toggle.getAttribute('aria-expanded')).toBe('false');
      expect(f.viewer.dataset.state).toBe('closed');
    } finally {
      cleanup();
    }
  });
});
