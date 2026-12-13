import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Content-Security-Policy for the built app only (the dev server needs inline HMR scripts).
// Media and art come from the app's own valor:// protocol or blob: URLs; no network sources.
const csp: Plugin = {
  name: 'valor-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace(
      '<head>',
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: valor:; media-src 'self' blob: valor:; connect-src 'self' valor:; object-src 'none'; base-uri 'none'; form-action 'none'" />`,
    ),
}

// https://vite.dev/config/
export default defineConfig({
  // Relative asset paths so the packaged app can load dist/index.html from disk.
  base: './',
  plugins: [react(), csp],
  server: { port: 5173, strictPort: true },
})
