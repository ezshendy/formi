CREATE TABLE IF NOT EXISTS media (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  storage_key TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  mime_type TEXT,
  byte_size BIGINT CHECK (byte_size IS NULL OR byte_size >= 0),
  width INTEGER CHECK (width IS NULL OR width > 0),
  height INTEGER CHECK (height IS NULL OR height > 0),
  alt_text TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS projects (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  legacy_id TEXT UNIQUE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  project_type TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  year TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL DEFAULT '',
  short_description TEXT NOT NULL DEFAULT '',
  concept TEXT NOT NULL DEFAULT '',
  project_story TEXT NOT NULL DEFAULT '',
  materials_description TEXT NOT NULL DEFAULT '',
  material_tags TEXT[] NOT NULL DEFAULT '{}',
  seo_title TEXT NOT NULL DEFAULT '',
  meta_description TEXT NOT NULL DEFAULT '',
  legacy_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS projects_public_order_idx ON projects (status, sort_order, updated_at DESC);
CREATE INDEX IF NOT EXISTS projects_featured_idx ON projects (featured) WHERE status = 'published';

CREATE TABLE IF NOT EXISTS project_categories (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS project_category_links (
  project_id BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  category_id BIGINT NOT NULL REFERENCES project_categories(id) ON DELETE RESTRICT,
  PRIMARY KEY (project_id, category_id)
);
CREATE TABLE IF NOT EXISTS project_services (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS project_service_links (
  project_id BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  service_id BIGINT NOT NULL REFERENCES project_services(id) ON DELETE RESTRICT,
  PRIMARY KEY (project_id, service_id)
);
CREATE TABLE IF NOT EXISTS project_media (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  media_id BIGINT NOT NULL REFERENCES media(id) ON DELETE RESTRICT,
  role TEXT NOT NULL DEFAULT 'gallery' CHECK (role IN ('hero', 'thumbnail', 'feature', 'gallery', 'material')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  alt_text TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  UNIQUE (project_id, media_id, role)
);

CREATE TABLE IF NOT EXISTS journal_categories (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS journal_articles (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  legacy_id TEXT UNIQUE,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  category_id BIGINT REFERENCES journal_categories(id) ON DELETE SET NULL,
  dek TEXT NOT NULL DEFAULT '',
  intro TEXT NOT NULL DEFAULT '',
  reading_time TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  featured_media_id BIGINT REFERENCES media(id) ON DELETE SET NULL,
  seo_title TEXT NOT NULL DEFAULT '',
  meta_description TEXT NOT NULL DEFAULT '',
  legacy_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS journal_public_order_idx ON journal_articles (status, updated_at DESC);
CREATE TABLE IF NOT EXISTS journal_sections (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  article_id BIGINT NOT NULL REFERENCES journal_articles(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  heading TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  media_id BIGINT REFERENCES media(id) ON DELETE SET NULL,
  caption TEXT NOT NULL DEFAULT '',
  alt_text TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS enquiries (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  project_type TEXT NOT NULL DEFAULT '',
  service TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  approximate_area TEXT NOT NULL DEFAULT '',
  project_stage TEXT NOT NULL DEFAULT '',
  timeline TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'qualified', 'meeting_scheduled', 'proposal_sent', 'won', 'lost', 'archived')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  assigned_admin_id BIGINT REFERENCES admin_users(id) ON DELETE SET NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  follow_up_at TIMESTAMPTZ,
  last_contacted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS enquiries_status_created_idx ON enquiries (status, created_at DESC);
CREATE INDEX IF NOT EXISTS enquiries_follow_up_idx ON enquiries (follow_up_at) WHERE follow_up_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS enquiries_email_idx ON enquiries (email);
CREATE TABLE IF NOT EXISTS enquiry_notes (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  enquiry_id BIGINT NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  admin_id BIGINT REFERENCES admin_users(id) ON DELETE SET NULL,
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS enquiry_activity (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  enquiry_id BIGINT NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  admin_id BIGINT REFERENCES admin_users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contact_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  main_email TEXT NOT NULL DEFAULT '', secondary_email TEXT NOT NULL DEFAULT '',
  main_phone TEXT NOT NULL DEFAULT '', whatsapp_number TEXT NOT NULL DEFAULT '', whatsapp_link TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '', maps_link TEXT NOT NULL DEFAULT '', working_hours TEXT NOT NULL DEFAULT '',
  intro_text TEXT NOT NULL DEFAULT '', cta_text TEXT NOT NULL DEFAULT '',
  show_main_email BOOLEAN NOT NULL DEFAULT TRUE, show_secondary_email BOOLEAN NOT NULL DEFAULT FALSE,
  show_phone BOOLEAN NOT NULL DEFAULT TRUE, show_whatsapp BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO contact_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
CREATE TABLE IF NOT EXISTS social_links (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  platform TEXT NOT NULL UNIQUE,
  url TEXT NOT NULL DEFAULT '',
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS admin_activity (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id BIGINT REFERENCES admin_users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_activity_created_idx ON admin_activity (created_at DESC);
