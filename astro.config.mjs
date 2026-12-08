import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import rehypeRaw from 'rehype-raw';
import turnSteps from './src/plugins/turn-steps.mjs';

// Actions passes the real Pages URL, including the repository subpath.
const pagesURL = process.env.PAGES_URL;
const deployment = pagesURL ? new URL(pagesURL) : undefined;

export default defineConfig({
  output: 'static',
  site: deployment?.origin ?? process.env.SITE_URL ?? 'https://example.com',
  base: deployment?.pathname ?? process.env.BASE_PATH ?? '/',
  trailingSlash: 'always',
  markdown: {
    processor: unified({ rehypePlugins: [rehypeRaw, turnSteps] }),
  },
});
