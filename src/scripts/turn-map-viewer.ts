import { prepareLocalTurnImages } from './turn-map-images';

export function initializeTurnMapViewer(root: HTMLElement): () => void {
  const viewer = root.querySelector<HTMLElement>('[data-turn-viewer]');
  if (!viewer) return () => {};
  const toggle = viewer.querySelector<HTMLButtonElement>(
    '[data-toggle-turn-viewer]',
  )!;
  const panel = viewer.querySelector<HTMLElement>('[data-turn-viewer-panel]')!;
  const select = viewer.querySelector<HTMLSelectElement>(
    '[data-turn-viewer-route]',
  )!;
  const status = viewer.querySelector<HTMLElement>(
    '[data-turn-viewer-status]',
  )!;
  const retry = viewer.querySelector<HTMLButtonElement>(
    '[data-retry-turn-viewer]',
  )!;
  const cards = Array.from(
    viewer.querySelectorAll<HTMLElement>('[data-screen-turn-card]'),
  );
  let version = 0;
  let disposed = false;

  const load = async () => {
    if (panel.hidden || disposed) return;
    const request = ++version;
    const selected = cards.filter(
      (card) =>
        select.value === 'all' || card.dataset.screenTurnRoute === select.value,
    );
    cards.forEach((card) => {
      card.hidden = !selected.includes(card);
    });
    const images = selected.flatMap((card) =>
      Array.from(
        card.querySelectorAll<HTMLImageElement>('[data-screen-turn-src]'),
      ),
    );
    viewer.dataset.state = 'loading';
    panel.setAttribute('aria-busy', 'true');
    status.textContent = 'Loading turn-by-turn street maps…';
    retry.hidden = true;
    try {
      await prepareLocalTurnImages(images, 'screenTurnSrc');
      if (disposed || request !== version || panel.hidden) return;
      viewer.dataset.state = 'ready';
      const reviews = selected.length - images.length;
      status.textContent = `Showing ${selected.length} turn cards · ${select.selectedOptions[0]?.textContent ?? 'Selected route'}${reviews ? ` · ${reviews} location-review ${reviews === 1 ? 'card' : 'cards'}` : ''}.`;
    } catch {
      if (disposed || request !== version || panel.hidden) return;
      viewer.dataset.state = 'error';
      status.textContent =
        'Some turn maps could not load. Use Retry turn maps; the written instructions remain available.';
      retry.hidden = false;
    } finally {
      if (!disposed && request === version)
        panel.setAttribute('aria-busy', 'false');
    }
  };
  const close = () => {
    version++;
    panel.hidden = true;
    panel.setAttribute('aria-busy', 'false');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = 'View turn-by-turn maps';
    viewer.dataset.state = 'closed';
  };
  const onToggle = () => {
    if (!panel.hidden) {
      close();
      return;
    }
    const active = root.dataset.activeRoute;
    if (
      active &&
      Array.from(select.options).some((option) => option.value === active)
    )
      select.value = active;
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    toggle.textContent = 'Hide turn-by-turn maps';
    void load();
  };
  const onChange = () => {
    void load();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !panel.hidden) {
      event.preventDefault();
      close();
      toggle.focus();
    }
  };
  toggle.disabled = false;
  toggle.addEventListener('click', onToggle);
  select.addEventListener('change', onChange);
  retry.addEventListener('click', onChange);
  panel.addEventListener('keydown', onKey);
  return () => {
    disposed = true;
    version++;
    toggle.removeEventListener('click', onToggle);
    select.removeEventListener('change', onChange);
    retry.removeEventListener('click', onChange);
    panel.removeEventListener('keydown', onKey);
  };
}
