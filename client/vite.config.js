import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { topics } from '../server/content/index.js'
import { staticRoutes, metadata } from './src/data/metadata.js'

const escape = (value) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
const site =
  process.env.SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL && 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL)
const origin = site ? new URL(site).origin : ''
const publish =
  origin.startsWith('https://') && (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === 'production')

// Emit complete heads so link previews work without running React.
function routeDocuments() {
  return {
    name: 'academy-route-documents',
    writeBundle({ dir }) {
      const shell = readFileSync(join(dir, 'index.html'), 'utf8')
      const routes = [...staticRoutes, ...topics.map((t) => '/topic/' + t.id), '/topic/custom-0', '/404']
      const urls = []
      mkdirSync(join(dir, 'topic'), { recursive: true })
      for (const path of routes) {
        const { title, description, privatePage } = metadata(path, topics)
        const url = !privatePage && origin ? origin + path : ''
        if (url) urls.push('<url><loc>' + escape(url) + '</loc></url>')
        const tags = [
          '<title>' + escape(title) + '</title>',
          '<meta name="description" content="' + escape(description) + '">',
          '<meta name="robots" content="' + (publish && !privatePage ? 'index, follow' : 'noindex') + '">',
          '<meta property="og:type" content="website">',
          '<meta property="og:site_name" content="Data Analytics Academy">',
          '<meta property="og:title" content="' + escape(title) + '">',
          '<meta property="og:description" content="' + escape(description) + '">',
          '<meta property="og:image" content="' + escape(origin) + '/social.png">',
          '<meta property="og:image:width" content="1200">',
          '<meta property="og:image:height" content="630">',
          '<meta property="og:image:alt" content="Data Analytics Academy against a teal hillside at sunrise">',
          '<meta name="twitter:card" content="summary_large_image">',
          url && '<link rel="canonical" href="' + escape(url) + '">',
          url && '<meta property="og:url" content="' + escape(url) + '">',
        ].filter(Boolean)
        const file = (path === '/' ? 'index' : path.slice(1)) + '.html'
        writeFileSync(
          join(dir, file),
          shell.replace(/<title>.*?<\/title>/, () => tags.join('\n    ')),
        )
      }
      writeFileSync(
        join(dir, 'robots.txt'),
        publish
          ? 'User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n'
          : 'User-agent: *\nDisallow: /\n',
      )
      writeFileSync(
        join(dir, 'sitemap.xml'),
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
          urls.join('\n') +
          '\n</urlset>\n',
      )
    },
  }
}

export default defineConfig({
  plugins: [react(), routeDocuments()],
  define: { __SITE_ORIGIN__: JSON.stringify(origin), __PUBLIC_BUILD__: JSON.stringify(publish) },
  server: { proxy: { '/api': 'http://localhost:3001' } },
})
