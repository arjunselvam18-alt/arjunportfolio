import { neon, type NeonQueryFunction } from '@neondatabase/serverless';

export type SqlClient = NeonQueryFunction<false, false>;

let cachedSql: SqlClient | null = null;
let cachedConnectionString: string | null = null;
let schemaReadyPromise: Promise<void> | null = null;

export function getDatabaseUrl(): string {
  return (process.env.DATABASE_URL || '').trim();
}

export function isDatabaseConfigured(): boolean {
  return Boolean(getDatabaseUrl());
}

export function getDb(): SqlClient {
  const connectionString = getDatabaseUrl();
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL environment variable is not configured. Set it in your server environment before accessing Neon PostgreSQL.',
    );
  }

  if (!cachedSql || cachedConnectionString !== connectionString) {
    cachedSql = neon(connectionString);
    cachedConnectionString = connectionString;
    schemaReadyPromise = null;
  }

  return cachedSql;
}

/**
 * Idempotent DDL statements kept in sync with lib/server/schema.sql.
 * Calling ensureDatabaseSchema() is safe across repeated serverless cold starts
 * and never drops or overwrites existing records.
 */
export const SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS owner_credentials (
    id TEXT PRIMARY KEY CHECK (id = 'owner'),
    email TEXT NOT NULL,
    salt TEXT NOT NULL,
    hash TEXT NOT NULL,
    claimed_once BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS revoked_tokens (
    jti TEXT PRIMARY KEY,
    expires_at BIGINT NOT NULL,
    revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_revoked_tokens_expires_at
    ON revoked_tokens (expires_at)`,
  `CREATE TABLE IF NOT EXISTS auth_rate_limits (
    client_key TEXT PRIMARY KEY,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    reset_at BIGINT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_reset_at
    ON auth_rate_limits (reset_at)`,
  `CREATE TABLE IF NOT EXISTS portfolio_meta (
    id TEXT PRIMARY KEY CHECK (id = 'main'),
    initialized BOOLEAN NOT NULL DEFAULT FALSE,
    initialized_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS portfolio_profile (
    id TEXT PRIMARY KEY CHECK (id = 'main'),
    name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT '',
    headline TEXT NOT NULL DEFAULT '',
    intro TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    github_url TEXT NOT NULL DEFAULT '',
    linkedin_url TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    career_goals TEXT NOT NULL DEFAULT '',
    availability TEXT NOT NULL DEFAULT '',
    technical_interests JSONB NOT NULL DEFAULT '[]'::jsonb,
    strengths JSONB NOT NULL DEFAULT '[]'::jsonb,
    primary_cta_label TEXT NOT NULL DEFAULT 'Explore Projects',
    primary_cta_target TEXT NOT NULL DEFAULT 'projects',
    secondary_cta_label TEXT NOT NULL DEFAULT 'Download Resume',
    secondary_cta_target TEXT NOT NULL DEFAULT 'resume-download',
    hero_cohort_label TEXT NOT NULL DEFAULT 'Class of 2029',
    hero_highlight_availability TEXT NOT NULL DEFAULT 'Internships & Freelance',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS skills (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('technical', 'learning', 'soft')),
    sub_group TEXT,
    level TEXT NOT NULL DEFAULT 'Intermediate',
    description TEXT NOT NULL DEFAULT '',
    learning_category TEXT,
    learning_status TEXT,
    icon TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_public BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_skills_sort_order
    ON skills (sort_order)`,
  `CREATE TABLE IF NOT EXISTS coding_profiles (
    id TEXT PRIMARY KEY,
    platform TEXT NOT NULL,
    username TEXT NOT NULL DEFAULT '',
    profile_url TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_public BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_coding_profiles_sort_order
    ON coding_profiles (sort_order)`,
  `CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    short_description TEXT NOT NULL DEFAULT '',
    full_details TEXT NOT NULL DEFAULT '',
    overview TEXT NOT NULL DEFAULT '',
    problem_statement TEXT NOT NULL DEFAULT '',
    solution TEXT NOT NULL DEFAULT '',
    key_features JSONB NOT NULL DEFAULT '[]'::jsonb,
    technologies JSONB NOT NULL DEFAULT '[]'::jsonb,
    role_intro TEXT NOT NULL DEFAULT '',
    role_contributions JSONB NOT NULL DEFAULT '[]'::jsonb,
    challenges_and_learning JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'Active',
    status_detail TEXT NOT NULL DEFAULT '',
    github_url TEXT NOT NULL DEFAULT '',
    live_url TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    featured BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_public BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_projects_sort_order
    ON projects (sort_order)`,
  `CREATE TABLE IF NOT EXISTS education_profile (
    id TEXT PRIMARY KEY CHECK (id = 'main'),
    tenth_school_name TEXT NOT NULL DEFAULT '',
    tenth_percentage TEXT NOT NULL DEFAULT '',
    twelfth_school_name TEXT NOT NULL DEFAULT '',
    twelfth_percentage TEXT NOT NULL DEFAULT '',
    college_name TEXT NOT NULL DEFAULT '',
    college_location TEXT NOT NULL DEFAULT 'Chennai, Tamil Nadu',
    degree TEXT NOT NULL DEFAULT '',
    duration TEXT NOT NULL DEFAULT '',
    current_year TEXT NOT NULL DEFAULT '',
    current_cgpa TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS semesters (
    semester_number INTEGER PRIMARY KEY CHECK (semester_number BETWEEN 1 AND 8),
    id TEXT NOT NULL,
    sgpa TEXT NOT NULL DEFAULT '',
    is_public BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS highlights (
    id TEXT PRIMARY KEY CHECK (id = 'main'),
    problems_solved TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS portfolio_documents (
    doc_key TEXT PRIMARY KEY,
    folder TEXT NOT NULL CHECK (folder IN ('resume', 'profile-photo', 'marksheets')),
    blob_url TEXT,
    blob_access TEXT NOT NULL DEFAULT 'private' CHECK (blob_access IN ('public', 'private')),
    file_path TEXT,
    file_name TEXT NOT NULL DEFAULT '',
    mime_type TEXT NOT NULL DEFAULT '',
    size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
    is_public BOOLEAN NOT NULL DEFAULT FALSE,
    deleted BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE portfolio_documents
    ADD COLUMN IF NOT EXISTS blob_access TEXT NOT NULL DEFAULT 'private'`,
  `CREATE INDEX IF NOT EXISTS idx_portfolio_documents_folder
    ON portfolio_documents (folder)`,
  `CREATE INDEX IF NOT EXISTS idx_portfolio_documents_file_path
    ON portfolio_documents (file_path)
    WHERE deleted = FALSE`,
  `CREATE TABLE IF NOT EXISTS credentials (
    id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('certificate', 'achievement', 'workshop')),
    title TEXT NOT NULL,
    organization TEXT NOT NULL DEFAULT '',
    date_label TEXT NOT NULL DEFAULT '',
    category TEXT,
    entry_type TEXT CHECK (entry_type IS NULL OR entry_type IN ('Workshop', 'Training', 'Internship')),
    result TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    skills JSONB NOT NULL DEFAULT '[]'::jsonb,
    credential_id TEXT NOT NULL DEFAULT '',
    credential_url TEXT NOT NULL DEFAULT '',
    blob_url TEXT,
    blob_access TEXT NOT NULL DEFAULT 'private' CHECK (blob_access IN ('public', 'private')),
    file_path TEXT,
    file_name TEXT,
    mime_type TEXT,
    size_bytes BIGINT CHECK (size_bytes IS NULL OR size_bytes >= 0),
    is_public BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (kind, id)
  )`,
  `ALTER TABLE credentials
    ADD COLUMN IF NOT EXISTS category TEXT`,
  `ALTER TABLE credentials
    ADD COLUMN IF NOT EXISTS blob_access TEXT NOT NULL DEFAULT 'private'`,
  `ALTER TABLE credentials
    ADD COLUMN IF NOT EXISTS sort_order INTEGER`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_credentials_kind_id
    ON credentials (kind, id)`,
  `CREATE INDEX IF NOT EXISTS idx_credentials_kind_created
    ON credentials (kind, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_credentials_kind_sort
    ON credentials (kind, sort_order ASC NULLS LAST, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_credentials_file_path
    ON credentials (file_path)
    WHERE file_path IS NOT NULL`,
  `DO $$
  BEGIN
    IF EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'credentials'::regclass AND conname = 'credentials_pkey'
    ) THEN
      IF (
        SELECT array_agg(a.attname::text ORDER BY k.pos)
        FROM pg_constraint c
        CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, pos)
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
        WHERE c.conrelid = 'credentials'::regclass AND c.conname = 'credentials_pkey'
      ) = ARRAY['id'] THEN
        ALTER TABLE credentials DROP CONSTRAINT credentials_pkey;
        ALTER TABLE credentials ADD CONSTRAINT credentials_pkey PRIMARY KEY (kind, id);
      END IF;
    END IF;
  EXCEPTION WHEN undefined_table THEN
    NULL;
  END $$;`,
  `DO $$
  BEGIN
    ALTER TABLE portfolio_documents
      ADD CONSTRAINT chk_portfolio_documents_blob_access
      CHECK (blob_access IN ('public', 'private'));
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$;`,
  `DO $$
  BEGIN
    ALTER TABLE portfolio_documents
      ADD CONSTRAINT chk_portfolio_documents_size_nonneg
      CHECK (size_bytes >= 0);
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$;`,
  `DO $$
  BEGIN
    ALTER TABLE credentials
      ADD CONSTRAINT chk_credentials_blob_access
      CHECK (blob_access IN ('public', 'private'));
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$;`,
  `DO $$
  BEGIN
    ALTER TABLE credentials
      ADD CONSTRAINT chk_credentials_size_nonneg
      CHECK (size_bytes IS NULL OR size_bytes >= 0);
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$;`,
  `DO $$
  BEGIN
    ALTER TABLE credentials
      ADD CONSTRAINT chk_credentials_entry_type
      CHECK (entry_type IS NULL OR entry_type IN ('Workshop', 'Training', 'Internship'));
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$;`,
  `CREATE TABLE IF NOT EXISTS contact_messages (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_contact_messages_created_at
    ON contact_messages (created_at DESC)`,
];

export async function ensureDatabaseSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    const sql = getDb();
    schemaReadyPromise = (async () => {
      for (const statement of SCHEMA_STATEMENTS) {
        await sql.query(statement);
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

export async function checkDatabaseHealth(): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  const sql = getDb();
  await sql`SELECT 1`;
  return true;
}
