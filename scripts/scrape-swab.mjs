#!/usr/bin/env node
// Scrape the public swab.works homepage into static portfolio content and
// self-hosted WebP images. Only public page content and images are read; no
// customer, cart, or account data is touched.
//
// Usage: node scripts/scrape-swab.mjs [--source https://swab.works/] [--out site]

import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const SOURCE = arg('--source', 'https://swab.works/').replace(/\/?$/, '/');
const OUT = path.resolve(ROOT, arg('--out', '.'));
const IMG_DIR = path.join(OUT, 'assets', 'img');
const TMP_DIR = path.join(OUT, '.scrape-tmp');

const PROJECT_SLUGS = [
  'doorstop-v2',
  'bag-40',
  'tpu-strap',
  'gold-spacebar',
  'doorstop-v1',
  '0m0-keycap',
  'box-of-chocolates'
];

const decodeEntities = (value) =>
  String(value || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

const stripTags = (value) =>
  decodeEntities(String(value || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

const slugify = (value) =>
  stripTags(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

function splitSections(html) {
  const re = /<div id="(shopify-section-[^"]+)"[^>]*class="[^"]*shopify-section[^"]*"[^>]*>/g;
  const matches = [...html.matchAll(re)];
  return matches.map((match, index) => {
    const start = match.index;
    const end = index + 1 < matches.length ? matches[index + 1].index : html.length;
    return { id: match[1], html: html.slice(start, end) };
  });
}

function extractImageTemplates(html) {
  const templates = [];
  const seen = new Set();
  for (const match of html.matchAll(/<img\b[^>]*>/g)) {
    const tag = match[0];
    const dataSrc = tag.match(/data-src="([^"]+)"/);
    const src = tag.match(/\bsrc="([^"]+)"/);
    const alt = tag.match(/\balt="([^"]*)"/);
    const raw = dataSrc?.[1] || src?.[1] || '';
    if (!raw) continue;
    let template = raw.replace(/^\/\//, 'https://');
    if (!template.includes('{width}')) {
      // noscript fallback: normalize to the width-template variant.
      template = template.replace(/_(\d+x\d*|x\d+)\./, '_{width}x.');
    }
    if (seen.has(template)) continue;
    seen.add(template);
    templates.push({ template, alt: decodeEntities(alt?.[1] || '') });
  }
  return templates;
}

function parseHome(html) {
  const sections = splitSections(html);
  const projects = [];
  const concepts = [];
  let completedFeature = null;
  let conceptsFeature = null;
  let mode = 'pre';

  for (const section of sections) {
    const { id, html: block } = section;

    if (id === 'shopify-section-collection-list') continue;

    if (id.includes('shopify-section-feature_row')) {
      const titleMatch = block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/);
      const title = titleMatch ? stripTags(titleMatch[1]) : '';
      const descMatch = block.match(/<div class="rte[^"]*">([\s\S]*?)<\/div>/);
      const description = descMatch ? stripTags(descMatch[1]) : '';
      const images = extractImageTemplates(block);
      if (title.toLowerCase().includes('completed projects')) {
        completedFeature = {
          title,
          description,
          imageTemplate: images[0]?.template || '',
          alt: '18-carat gold keycap photo'
        };
        mode = 'projects';
      } else if (title.toLowerCase().includes('concepts')) {
        conceptsFeature = {
          title,
          description,
          imageTemplate: images[0]?.template || '',
          alt: 'Concept keycap CAD render'
        };
        mode = 'concepts';
      }
      continue;
    }

    if (id.includes('shopify-section-rich_text')) {
      const title = stripTags(block);
      if (!title) continue;
      if (mode === 'projects') {
        const index = projects.length;
        const slug = PROJECT_SLUGS[index] || slugify(title);
        projects.push({ title, slug, description: '', images: [] });
      }
      continue;
    }

    if (id.includes('shopify-section-gallery')) {
      const images = extractImageTemplates(block);
      if (!images.length) continue;
      if (mode === 'projects' && projects.length) {
        projects[projects.length - 1].images.push(...images);
      } else if (mode === 'concepts') {
        concepts.push(...images);
      }
    }
  }

  return { completedFeature, projects, conceptsFeature, concepts };
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Callbox portfolio importer (self-hosted personal site)' }
  });
  if (!response.ok) throw new Error(`GET ${url} -> ${response.status}`);
  return response.text();
}

async function fetchBuffer(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Callbox portfolio importer (self-hosted personal site)' }
  });
  if (!response.ok) throw new Error(`GET ${url} -> ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

function templateUrl(template, width = 1600) {
  return template.replace('{width}', String(width));
}

async function downloadWebp(target, url, { fit = '1600x1600>', quality = 82 } = {}) {
  const extMatch = new URL(url).pathname.match(/\.([a-z0-9]+)$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
  const tmp = path.join(TMP_DIR, `${target}.${ext}`);
  const out = path.join(IMG_DIR, `${target}.webp`);
  await mkdir(path.dirname(out), { recursive: true });
  await mkdir(TMP_DIR, { recursive: true });
  const buffer = await fetchBuffer(url);
  await writeFile(tmp, buffer);
  execFileSync(
    'magick',
    [tmp, '-strip', '-resize', fit, '-quality', String(quality), out],
    { stdio: 'pipe' }
  );
  return out;
}

async function main() {
  console.log(`Fetching ${SOURCE}`);
  const html = await fetchText(SOURCE);
  const parsed = parseHome(html);
  if (!parsed.projects.length || !parsed.concepts.length) {
    throw new Error(
      `Could not parse expected sections (projects=${parsed.projects.length}, concepts=${parsed.concepts.length})`
    );
  }

  await rm(TMP_DIR, { recursive: true, force: true });
  await rm(IMG_DIR, { recursive: true, force: true });
  await mkdir(IMG_DIR, { recursive: true });

  const manifest = {
    source: SOURCE,
    scrapedAt: new Date().toISOString(),
    logo: null,
    completed: {
      title: parsed.completedFeature?.title || 'Completed projects',
      description: parsed.completedFeature?.description || '',
      image: null
    },
    projects: [],
    concepts: {
      title: parsed.conceptsFeature?.title || 'Concepts and designs',
      description: parsed.conceptsFeature?.description || '',
      image: null,
      images: []
    }
  };

  // Logo mark: crop the emblem (stars + smile) and make it white for dark UI.
  await mkdir(TMP_DIR, { recursive: true });
  const logoTmp = path.join(TMP_DIR, 'logo.png');
  await writeFile(
    logoTmp,
    await fetchBuffer('https://swab.works/cdn/shop/files/swab_logo_bw2_600x600.png?v=1638086464')
  );
  const logoOut = path.join(IMG_DIR, 'logo-mark.webp');
  const logoMask = path.join(TMP_DIR, 'logo-mask.png');
  // The source logo is black artwork on opaque white. Convert the artwork to a
  // white mark with a real transparent background (alpha = inverted luminance).
  execFileSync(
    'magick',
    [
      logoTmp,
      '-crop',
      '526x440+0+0',
      '+repage',
      '-colorspace',
      'Gray',
      '-negate',
      '-alpha',
      'off',
      logoMask
    ],
    { stdio: 'pipe' }
  );
  execFileSync(
    'magick',
    [
      '-size',
      '526x440',
      'xc:white',
      logoMask,
      '-alpha',
      'off',
      '-compose',
      'CopyOpacity',
      '-composite',
      '-trim',
      '+repage',
      '-resize',
      '220x184>',
      '-quality',
      '90',
      logoOut
    ],
    { stdio: 'pipe' }
  );
  manifest.logo = 'assets/img/logo-mark.webp';
  console.log('✓ logo-mark');

  if (parsed.completedFeature?.imageTemplate) {
    await downloadWebp('completed-hero', templateUrl(parsed.completedFeature.imageTemplate, 1600));
    manifest.completed.image = 'assets/img/completed-hero.webp';
    console.log('✓ completed-hero');
  }

  for (let p = 0; p < parsed.projects.length; p += 1) {
    const project = parsed.projects[p];
    const images = [];
    for (let i = 0; i < project.images.length; i += 1) {
      const target = `${project.slug}-${i + 1}`;
      await downloadWebp(target, templateUrl(project.images[i].template, 1600));
      images.push({
        src: `assets/img/${target}.webp`,
        alt: `${project.title} — view ${i + 1}`,
        originalUrl: templateUrl(project.images[i].template, 1600)
      });
      console.log(`✓ ${target}`);
    }
    manifest.projects.push({
      title: project.title,
      slug: project.slug,
      description: project.description,
      images
    });
  }

  if (parsed.conceptsFeature?.imageTemplate) {
    await downloadWebp('concept-hero', templateUrl(parsed.conceptsFeature.imageTemplate, 1600));
    manifest.concepts.image = 'assets/img/concept-hero.webp';
    console.log('✓ concept-hero');
  }

  for (let i = 0; i < parsed.concepts.length; i += 1) {
    const target = `concept-${String(i + 1).padStart(2, '0')}`;
    await downloadWebp(target, templateUrl(parsed.concepts[i].template, 1600));
    manifest.concepts.images.push({
      src: `assets/img/${target}.webp`,
      alt: `Concept and design study ${i + 1}`,
      originalUrl: templateUrl(parsed.concepts[i].template, 1600)
    });
    console.log(`✓ ${target}`);
  }

  await rm(TMP_DIR, { recursive: true, force: true });
  await writeFile(
    path.join(OUT, 'content.json'),
    JSON.stringify(manifest, null, 2) + '\n'
  );
  console.log(
    `Done: ${manifest.projects.length} projects, ${manifest.concepts.images.length} concepts`
  );
}

main().catch((err) => {
  console.error(err.stack || err.message);
  process.exit(1);
});
