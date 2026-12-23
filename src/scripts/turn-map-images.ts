export async function prepareLocalTurnImages(
  images: HTMLImageElement[],
  sourceKey: 'turnMapSrc' | 'screenTurnSrc',
): Promise<void> {
  if (!images.length) return;
  let timeout: number | undefined;
  try {
    await Promise.race([
      Promise.all(
        images.map(async (image) => {
          const source = image.dataset[sourceKey];
          if (!source) throw new Error('Missing local turn-map source.');
          image.loading = 'eager';
          if (
            image.getAttribute('src') !== source ||
            (image.complete && image.naturalWidth === 0)
          )
            image.src = source;
          await image.decode();
        }),
      ),
      new Promise<never>((_, reject) => {
        timeout = window.setTimeout(
          () => reject(new Error('Turn maps timed out.')),
          20000,
        );
      }),
    ]);
  } finally {
    window.clearTimeout(timeout);
  }
}
