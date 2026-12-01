const path = require('node:path');

const MAX_TEXT = 20_000;
const MAX_NAME = 180;
const MAX_SLUG = 180;
const MEDIA_ROLES = new Set(['hero', 'thumbnail', 'feature', 'gallery', 'material']);

function cleanText(value, maxLength = MAX_TEXT) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function slugify(value) {
  return cleanText(value, MAX_SLUG)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG)
    .replace(/-+$/g, '');
}

function cleanList(value, maxItems = 40, maxLength = 100) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => cleanText(item, maxLength)).filter(Boolean))].slice(0, maxItems);
}

function cleanMedia(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 100).map((item, index) => {
    const mediaId = Number(item?.mediaId ?? item?.id);
    const role = MEDIA_ROLES.has(item?.role) ? item.role : 'gallery';
    return {
      mediaId,
      role,
      sortOrder: Number.isInteger(Number(item?.sortOrder)) ? Math.max(0, Number(item.sortOrder)) : index,
      altText: cleanText(item?.altText, 500),
      caption: cleanText(item?.caption, 1000)
    };
  }).filter((item) => Number.isSafeInteger(item.mediaId) && item.mediaId > 0);
}

function normalizeProject(input = {}) {
  const name = cleanText(input.name, MAX_NAME);
  const slug = slugify(input.slug || name);
  const status = ['draft', 'published', 'archived'].includes(input.status) ? input.status : 'draft';
  return {
    name,
    slug,
    projectType: cleanText(input.projectType, 120),
    status,
    featured: input.featured === true || input.featured === 'true',
    sortOrder: Number.isInteger(Number(input.sortOrder)) ? Math.max(0, Number(input.sortOrder)) : 0,
    year: cleanText(input.year, 30),
    location: cleanText(input.location, 180),
    scope: cleanText(input.scope, 500),
    shortDescription: cleanText(input.shortDescription, MAX_TEXT),
    concept: cleanText(input.concept, MAX_TEXT),
    projectStory: cleanText(input.projectStory, MAX_TEXT),
    materialsDescription: cleanText(input.materialsDescription, MAX_TEXT),
    materialTags: cleanList(input.materialTags, 40, 100),
    seoTitle: cleanText(input.seoTitle, 180),
    metaDescription: cleanText(input.metaDescription, 320),
    categories: cleanList(input.categories, 30),
    services: cleanList(input.services, 30),
    media: cleanMedia(input.media)
  };
}

function validateProject(project) {
  const errors = [];
  if (!project.name) errors.push('Project name is required.');
  if (!project.slug) errors.push('Slug must contain at least one English letter or number.');
  if (project.slug.length > MAX_SLUG) errors.push('Slug is too long.');
  return errors;
}

function safeUploadPath(storageKey, uploadDirectory) {
  const filename = path.basename(String(storageKey || ''));
  if (!/^[a-f0-9-]+\.(?:jpg|png|webp)$/.test(filename)) return null;
  const resolved = path.resolve(uploadDirectory, filename);
  return resolved.startsWith(`${path.resolve(uploadDirectory)}${path.sep}`) ? resolved : null;
}

module.exports = { cleanText, cleanList, cleanMedia, normalizeProject, slugify, validateProject, safeUploadPath };
