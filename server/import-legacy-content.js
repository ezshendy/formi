const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const { pool } = require('./db');

const ROOT = path.resolve(__dirname, '..');
const IMAGE_PATTERN = /^(?:\.\/)?assets\/images\//i;

function loadLegacyArray(file, globalName) {
  const source = require('node:fs').readFileSync(path.join(ROOT, file), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(source, sandbox, { timeout: 1000, filename: file });
  const records = sandbox.window[globalName];
  if (!Array.isArray(records)) throw new Error(`${file} did not define ${globalName} as an array`);
  return JSON.parse(JSON.stringify(records));
}

function text(value) {
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  return '';
}
function list(value) {
  if (Array.isArray(value)) return value.map(text).filter(Boolean);
  return text(value).split(',').map((item) => item.trim()).filter(Boolean);
}
function imagePaths(record) {
  const found = [];
  function visit(value, key = '') {
    if (typeof value === 'string' && IMAGE_PATTERN.test(value) && /image|img|photo|media|gallery|cover|hero|thumb/i.test(key)) {
      found.push(value.replace(/^\.\//, ''));
    } else if (Array.isArray(value)) {
      value.forEach((item) => visit(item, key));
    } else if (value && typeof value === 'object') {
      Object.entries(value).forEach(([childKey, child]) => visit(child, childKey));
    }
  }
  visit(record);
  return [...new Set(found)];
}
function slugFor(record) {
  const value = text(record.slug || record.id);
  if (!value) throw new Error('Legacy record is missing a slug/id');
  return value;
}

async function getOrCreateMedia(client, storageKey) {
  const filename = path.basename(storageKey);
  const result = await client.query(
    `INSERT INTO media (storage_key, original_name)
     VALUES ($1, $2)
     ON CONFLICT (storage_key) DO UPDATE SET original_name = EXCLUDED.original_name
     RETURNING id`,
    [storageKey, filename]
  );
  return result.rows[0].id;
}
async function linkCategories(client, table, linkTable, projectId, names) {
  for (const name of names) {
    const result = await client.query(
      `INSERT INTO ${table} (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [name]
    );
    const idColumn = table === 'project_categories' ? 'category_id' : 'category_id';
    await client.query(
      `INSERT INTO ${linkTable} (project_id, ${idColumn}) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [projectId, result.rows[0].id]
    );
  }
}

async function importProjects(client, projects) {
  for (let index = 0; index < projects.length; index += 1) {
    const p = projects[index];
    const slug = slugFor(p);
    const categories = list(p.category || p.categories);
    const services = list(p.services || p.service);
    const year = text(p.year);
    const result = await client.query(
      `INSERT INTO projects
       (legacy_id, name, slug, project_type, status, featured, sort_order, year, location,
        scope, short_description, concept, project_story, materials_description, material_tags,
        seo_title, meta_description, legacy_payload)
       VALUES ($1,$2,$3,$4,'published',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb)
       ON CONFLICT (legacy_id) DO UPDATE SET
        name=EXCLUDED.name, project_type=EXCLUDED.project_type, year=EXCLUDED.year,
        location=EXCLUDED.location, short_description=EXCLUDED.short_description,
        concept=EXCLUDED.concept, project_story=EXCLUDED.project_story,
        materials_description=EXCLUDED.materials_description, material_tags=EXCLUDED.material_tags,
        legacy_payload=EXCLUDED.legacy_payload, updated_at=now()
       RETURNING id`,
      [text(p.id) || slug, text(p.name || p.title) || slug,
       slug, text(p.projectType || p.type || categories[0]), Boolean(p.featured), index,
       year, text(p.location), text(p.scope), text(p.description || p.dek || p.summary),
       text(p.concept), text(p.story || p.narrative), text(p.materialsDescription || p.materials),
       list(p.materialTags || p.materialList), text(p.seoTitle), text(p.metaDescription), JSON.stringify(p)]
    );
    const projectId = result.rows[0].id;
    await linkCategories(client, 'project_categories', 'project_category_links', projectId, categories);
    for (const service of services) {
      const serviceResult = await client.query(
        'INSERT INTO project_services (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name=EXCLUDED.name RETURNING id',
        [service]
      );
      await client.query(
        'INSERT INTO project_service_links (project_id, service_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
        [projectId, serviceResult.rows[0].id]
      );
    }
    const paths = imagePaths(p);
    for (let imageIndex = 0; imageIndex < paths.length; imageIndex += 1) {
      const mediaId = await getOrCreateMedia(client, paths[imageIndex]);
      const role = imageIndex === 0 ? 'hero' : 'gallery';
      await client.query(
        `INSERT INTO project_media (project_id, media_id, role, sort_order)
         VALUES ($1,$2,$3,$4) ON CONFLICT (project_id, media_id, role) DO UPDATE SET sort_order=EXCLUDED.sort_order`,
        [projectId, mediaId, role, imageIndex]
      );
    }
  }
}

async function importJournal(client, articles) {
  for (const a of articles) {
    const slug = slugFor(a);
    const categoryName = text(a.category);
    let categoryId = null;
    if (categoryName) {
      const category = await client.query(
        'INSERT INTO journal_categories (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name=EXCLUDED.name RETURNING id',
        [categoryName]
      );
      categoryId = category.rows[0].id;
    }
    const paths = imagePaths(a);
    const featureMediaId = paths.length ? await getOrCreateMedia(client, paths[0]) : null;
    const legacyIntro = text(a.intro || a.body || a.content);
    const result = await client.query(
      `INSERT INTO journal_articles
       (legacy_id, title, slug, category_id, dek, intro, reading_time, status, featured,
        featured_media_id, seo_title, meta_description, legacy_payload)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'published',$8,$9,$10,$11,$12::jsonb)
       ON CONFLICT (legacy_id) DO UPDATE SET
        title=EXCLUDED.title, category_id=EXCLUDED.category_id, dek=EXCLUDED.dek,
        intro=EXCLUDED.intro, reading_time=EXCLUDED.reading_time,
        featured_media_id=EXCLUDED.featured_media_id, legacy_payload=EXCLUDED.legacy_payload,
        updated_at=now()
       RETURNING id`,
      [text(a.id) || slug, text(a.title) || slug, slug, categoryId,
       text(a.dek || a.description), legacyIntro, text(a.readingTime || a.read),
       Boolean(a.featured), featureMediaId, text(a.seoTitle), text(a.metaDescription), JSON.stringify(a)]
    );

    const articleId = result.rows[0].id;
    if (Array.isArray(a.sections)) {
      await client.query('DELETE FROM journal_sections WHERE article_id=$1', [articleId]);
      for (let i = 0; i < a.sections.length; i += 1) {
        const section = a.sections[i] || {};
        const sectionImages = imagePaths(section);
        const sectionMediaId = sectionImages.length ? await getOrCreateMedia(client, sectionImages[0]) : null;
        await client.query(
          `INSERT INTO journal_sections (article_id, sort_order, heading, body, media_id, caption, alt_text)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [articleId, i, text(section.heading || section.title), text(section.body || section.text),
           sectionMediaId, text(section.caption), text(section.alt || section.altText)]
        );
      }
    } else if (legacyIntro) {
      const sectionCount = await client.query('SELECT 1 FROM journal_sections WHERE article_id=$1 LIMIT 1', [articleId]);
      if (!sectionCount.rowCount) {
        await client.query(
          'INSERT INTO journal_sections (article_id, sort_order, heading, body) VALUES ($1,0,$2,$3)',
          [articleId, '', legacyIntro]
        );
      }
    }
  }
}

async function main() {
  const projects = loadLegacyArray('data.js', 'FORMI_PROJECTS');
  const articles = loadLegacyArray('journal-data.js', 'FORMI_JOURNAL');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await importProjects(client, projects);
    await importJournal(client, articles);
    await client.query('COMMIT');
    console.log(`Imported ${projects.length} projects and ${articles.length} journal articles. Legacy source files were not modified.`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Legacy content import failed:', error.message);
  process.exitCode = 1;
});
