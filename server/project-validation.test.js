const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeProject, slugify, validateProject, safeUploadPath } = require('./project-validation');
const path = require('node:path');

test('slugifies project names and strips unsafe separators', () => {
  assert.equal(slugify('Café / House — 2025'), 'cafe-house-2025');
  assert.equal(slugify('---'), '');
});

test('normalizes project defaults, tags, relationships, and media roles', () => {
  const project = normalizeProject({
    name: 'Sample House', categories: ['Residential', 'Residential', ''], services: ['Architecture'],
    materialTags: ['Stone'], media: [{ mediaId: 7, role: 'hero' }, { mediaId: 'bad', role: 'nope' }], featured: true
  });
  assert.equal(project.slug, 'sample-house');
  assert.deepEqual(project.categories, ['Residential']);
  assert.equal(project.media.length, 1);
  assert.equal(project.media[0].role, 'hero');
  assert.equal(project.featured, true);
  assert.deepEqual(validateProject(project), []);
});

test('rejects project without name or valid slug', () => {
  assert.deepEqual(validateProject(normalizeProject({ name: '---' })), [
    'Project name is required.', 'Slug must contain at least one English letter or number.'
  ]);
});

test('upload key resolution rejects traversal and accepts generated image names', () => {
  const directory = path.resolve('/tmp/formi-uploads');
  assert.equal(safeUploadPath('../secret.jpg', directory), null);
  assert.equal(safeUploadPath('8b1222bf-8b5c-4c1f-95bb-94e98ff9c201.webp', directory), path.join(directory, '8b1222bf-8b5c-4c1f-95bb-94e98ff9c201.webp'));
});
