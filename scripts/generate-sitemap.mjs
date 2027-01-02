import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function resolveSiteUrl() {
  const raw = (process.env.VITE_SITE_URL || '').trim();
  if (raw && /^https?:\/\//i.test(raw) && !/localhost|127\.0\.0\.1/i.test(raw)) {
    return raw.replace(/\/+$/, '');
  }
  return 'https://midad.app';
}

const SITE_URL = resolveSiteUrl();
const today = new Date().toISOString().slice(0, 10);

const coreRoutes = [
  {path: '/', priority: '1.0', changefreq: 'weekly'},
  {path: '/index', priority: '0.9', changefreq: 'weekly'},
  {path: '/reciters', priority: '0.9', changefreq: 'weekly'},
  {path: '/khatma', priority: '0.8', changefreq: 'monthly'},
  {path: '/hifz', priority: '0.8', changefreq: 'monthly'},
  {path: '/ruqyah', priority: '0.8', changefreq: 'monthly'},
  {path: '/display', priority: '0.8', changefreq: 'monthly'},
  {path: '/share', priority: '0.8', changefreq: 'monthly'},
  {path: '/notes', priority: '0.6', changefreq: 'monthly'},
  {path: '/settings', priority: '0.5', changefreq: 'monthly'},
];

const surahRoutes = Array.from({length: 114}, (_, i) => ({
  path: `/read/${i + 1}/1`,
  priority: i === 0 || i === 1 || i === 17 || i === 35 || i === 54 || i === 66 ? '0.9' : '0.7',
  changefreq: 'monthly',
}));

const allEntries = [...coreRoutes, ...surahRoutes];

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...allEntries.map(
    (entry) =>
      `  <url>\n    <loc>${SITE_URL}${entry.path}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
  ),
  '</urlset>',
  '',
].join('\n');

const publicDir = path.join(ROOT, 'public');
fs.mkdirSync(publicDir, {recursive: true});
const outPath = path.join(publicDir, 'sitemap.xml');
fs.writeFileSync(outPath, xml, 'utf8');
console.log(`Generated sitemap.xml with ${allEntries.length} URLs using base ${SITE_URL}`);
