import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

const siteUrl = process.env.PUBLIC_SITE_URL?.trim() || 'https://nsueee.com';

export default defineConfig({
  site: siteUrl,
  output: 'static',
  trailingSlash: 'ignore',
  integrations: [
    sitemap({
      filter: (page) => !page.includes('/admin')
    })
  ],
  build: {
    format: 'directory',
    inlineStylesheets: 'auto'
  },
  security: {
    checkOrigin: true
  },
  vite: {
    build: {
      sourcemap: false,
      assetsInlineLimit: (filePath) => (/\.(?:js|mjs)$/.test(filePath) ? false : undefined)
    }
  }
});
