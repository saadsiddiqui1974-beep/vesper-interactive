import { defineConfig } from 'vite';

export default defineConfig({
  // Keep the existing GitHub Pages project path, but use the site root on Cloudflare Pages.
  base: process.env.CF_PAGES === '1' ? '/' : '/vesper-interactive/',
});
