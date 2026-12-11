/**
 * Non-destructive local-to-Neon PostgreSQL + Dual Vercel Blob migration CLI.
 *
 * Defaults to --dry-run (reads data/portfolio-store.json and data/files/* without writing
 * to Neon or Vercel Blob, and never modifies or deletes local files).
 *
 * Usage:
 *   npx tsx scripts/migrate-local-to-neon.ts --dry-run
 *   npx tsx scripts/migrate-local-to-neon.ts --apply
 */
import 'dotenv/config';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  isPrivateBlobConfigured,
  isPublicBlobConfigured,
  resolveTargetBlobAccess,
  uploadBufferToBlobStore,
} from '../lib/server/blob.js';
import { ensureDatabaseSchema, getDb, isDatabaseConfigured } from '../lib/server/db.js';
import {
  type BlobAccessMode,
  clampStr,
  getLocalDbPath,
  type PortfolioStore,
  resolveSafeFilePath,
} from '../lib/server/localStore.js';

interface MigrationSummary {
  mode: 'dry-run' | 'apply';
  sourceExists: boolean;
  ownerCredential: boolean;
  profile: boolean;
  education: boolean;
  highlights: boolean;
  skills: number;
  codingProfiles: number;
  projects: number;
  semesters: number;
  documents: {
    publicCount: number;
    privateCount: number;
    skippedMissingFiles: number;
  };
  credentials: {
    itemsCount: number;
    publicFiles: number;
    privateFiles: number;
  };
  contactMessages: number;
}

function parseMode(): 'dry-run' | 'apply' {
  const args = new Set(process.argv.slice(2));
  if (args.has('--apply')) return 'apply';
  return 'dry-run';
}

function readLocalStoreReadOnly(): { exists: boolean; store: PortfolioStore | null } {
  const dbPath = getLocalDbPath();
  if (!fs.existsSync(dbPath)) {
    return { exists: false, store: null };
  }
  const raw = fs.readFileSync(dbPath, 'utf8');
  const parsed = JSON.parse(raw) as PortfolioStore;
  return { exists: true, store: parsed };
}

async function uploadLocalFileIfPresent(params: {
  relativePath: string | null | undefined;
  existingBlobUrl?: string | null;
  mimeType: string;
  access: BlobAccessMode;
  apply: boolean;
}): Promise<{
  uploaded: boolean;
  blobUrl: string | null;
  filePath: string | null;
  sizeBytes: number | null;
  missingLocalFile: boolean;
}> {
  const { relativePath, existingBlobUrl, mimeType, access, apply } = params;
  if (!relativePath) {
    return {
      uploaded: false,
      blobUrl: existingBlobUrl ?? null,
      filePath: null,
      sizeBytes: null,
      missingLocalFile: false,
    };
  }

  if (existingBlobUrl) {
    return {
      uploaded: false,
      blobUrl: existingBlobUrl,
      filePath: relativePath,
      sizeBytes: null,
      missingLocalFile: false,
    };
  }

  const resolved = resolveSafeFilePath(relativePath);
  if (!resolved || !fs.existsSync(resolved)) {
    return {
      uploaded: false,
      blobUrl: null,
      filePath: relativePath,
      sizeBytes: null,
      missingLocalFile: true,
    };
  }

  const stat = await fsp.stat(resolved);
  if (!apply) {
    return {
      uploaded: false,
      blobUrl: null,
      filePath: relativePath,
      sizeBytes: stat.size,
      missingLocalFile: false,
    };
  }

  const buffer = await fsp.readFile(resolved);
  const uploaded = await uploadBufferToBlobStore({
    filePath: relativePath,
    buffer,
    contentType: mimeType,
    access,
  });

  return {
    uploaded: true,
    blobUrl: uploaded.url,
    filePath: uploaded.pathname,
    sizeBytes: uploaded.size,
    missingLocalFile: false,
  };
}

async function runMigration(): Promise<void> {
  const mode = parseMode();
  const apply = mode === 'apply';
  const { exists, store } = readLocalStoreReadOnly();

  const summary: MigrationSummary = {
    mode,
    sourceExists: exists,
    ownerCredential: Boolean(store?.ownerCredential),
    profile: Boolean(store?.profile),
    education: Boolean(store?.education),
    highlights: Boolean(store?.highlights),
    skills: Array.isArray(store?.skills) ? store.skills.length : 0,
    codingProfiles: Array.isArray(store?.codingProfiles) ? store.codingProfiles.length : 0,
    projects: Array.isArray(store?.projects) ? store.projects.length : 0,
    semesters: Array.isArray(store?.semesters) ? store.semesters.length : 0,
    documents: {
      publicCount: 0,
      privateCount: 0,
      skippedMissingFiles: 0,
    },
    credentials: {
      itemsCount:
        (store?.credentials?.certificates?.length || 0) +
        (store?.credentials?.achievements?.length || 0) +
        (store?.credentials?.workshops?.length || 0),
      publicFiles: 0,
      privateFiles: 0,
    },
    contactMessages: Array.isArray(store?.contactMessages) ? store.contactMessages.length : 0,
  };

  if (!exists || !store) {
    console.log(
      JSON.stringify(
        {
          status: 'no_local_store',
          message: `No local store found at ${getLocalDbPath()}. Nothing to migrate.`,
          summary,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (apply) {
    if (!isDatabaseConfigured()) {
      throw new Error('DATABASE_URL is required when running with --apply.');
    }
    if (!isPublicBlobConfigured() || !isPrivateBlobConfigured()) {
      throw new Error(
        'Both BLOB_READ_WRITE_TOKEN and PRIVATE_BLOB_READ_WRITE_TOKEN are required when running with --apply.',
      );
    }
    await ensureDatabaseSchema();
  }

  const sql = apply ? getDb() : null;

  // 1. Owner credential (preserve already-claimed DB credential via ON CONFLICT DO NOTHING)
  if (apply && sql && store.ownerCredential) {
    await sql`
      INSERT INTO owner_credentials (id, email, salt, hash, claimed_once, updated_at)
      VALUES (
        'owner',
        ${store.ownerCredential.email || 'arjunselvam0618@gmail.com'},
        ${store.ownerCredential.salt},
        ${store.ownerCredential.hash},
        TRUE,
        NOW()
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }

  // 2. Profile, Education, Highlights, Skills, Coding Profiles, Projects, Semesters
  if (apply && sql && store.profile) {
    const p = store.profile;
    await sql`
      INSERT INTO portfolio_profile (
        id, name, role, headline, intro, bio, location, email, github_url, linkedin_url,
        avatar_url, career_goals, availability, technical_interests, strengths,
        primary_cta_label, primary_cta_target, secondary_cta_label, secondary_cta_target,
        hero_cohort_label, hero_highlight_availability, updated_at
      ) VALUES (
        'main',
        ${clampStr(p.name, 100)}, ${clampStr(p.role, 120)}, ${clampStr(p.headline, 200)},
        ${clampStr(p.intro, 800)}, ${clampStr(p.bio, 2000)}, ${clampStr(p.location, 120)},
        ${clampStr(p.email, 160)}, ${clampStr(p.githubUrl, 400)}, ${clampStr(p.linkedinUrl, 400)},
        ${clampStr(p.avatarUrl, 1000)}, ${clampStr(p.careerGoals, 1000)},
        ${clampStr(p.availability, 200)},
        ${JSON.stringify(Array.isArray(p.technicalInterests) ? p.technicalInterests : [])}::jsonb,
        ${JSON.stringify(Array.isArray(p.strengths) ? p.strengths : [])}::jsonb,
        ${clampStr(p.primaryCtaLabel, 60) || 'Explore Projects'},
        ${clampStr(p.primaryCtaTarget, 40) || 'projects'},
        ${clampStr(p.secondaryCtaLabel, 60) || 'Download Resume'},
        ${clampStr(p.secondaryCtaTarget, 40) || 'resume-download'},
        ${clampStr(p.heroCohortLabel, 80) || 'Class of 2029'},
        ${clampStr(p.heroHighlightAvailability, 200)},
        NOW()
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }

  if (apply && sql && Array.isArray(store.skills)) {
    for (const sk of store.skills) {
      if (!sk?.id) continue;
      await sql`
        INSERT INTO skills (
          id, name, category, sub_group, level, description, learning_category,
          learning_status, icon, sort_order, is_public, updated_at
        ) VALUES (
          ${String(sk.id)}, ${String(sk.name || '')}, ${String(sk.category || 'technical')},
          ${sk.subGroup ? String(sk.subGroup) : null}, ${String(sk.level || 'Intermediate')},
          ${String(sk.description || '')}, ${sk.learningCategory ? String(sk.learningCategory) : null},
          ${sk.learningStatus ? String(sk.learningStatus) : null}, ${sk.icon ? String(sk.icon) : null},
          ${Number(sk.order ?? 0)}, ${sk.isPublic !== false}, NOW()
        )
        ON CONFLICT (id) DO NOTHING
      `;
    }
  }

  if (apply && sql && Array.isArray(store.codingProfiles)) {
    for (const cp of store.codingProfiles) {
      if (!cp?.id) continue;
      await sql`
        INSERT INTO coding_profiles (
          id, platform, username, profile_url, sort_order, is_public, updated_at
        ) VALUES (
          ${String(cp.id)}, ${String(cp.platform || '')}, ${String(cp.username || '')},
          ${String(cp.profileUrl || '')}, ${Number(cp.order ?? 0)}, ${cp.isPublic !== false}, NOW()
        )
        ON CONFLICT (id) DO NOTHING
      `;
    }
  }

  if (apply && sql && Array.isArray(store.projects)) {
    for (const pr of store.projects) {
      if (!pr?.id) continue;
      await sql`
        INSERT INTO projects (
          id, title, short_description, full_details, overview, problem_statement, solution,
          key_features, technologies, role_intro, role_contributions, challenges_and_learning,
          status, status_detail, github_url, live_url, image_url, featured, sort_order, is_public, updated_at
        ) VALUES (
          ${String(pr.id)}, ${String(pr.title || '')}, ${String(pr.shortDescription || '')},
          ${String(pr.fullDetails || '')}, ${String(pr.overview || '')},
          ${String(pr.problemStatement || '')}, ${String(pr.solution || '')},
          ${JSON.stringify(Array.isArray(pr.keyFeatures) ? pr.keyFeatures : [])}::jsonb,
          ${JSON.stringify(Array.isArray(pr.technologies) ? pr.technologies : [])}::jsonb,
          ${String(pr.roleIntro || '')},
          ${JSON.stringify(Array.isArray(pr.roleContributions) ? pr.roleContributions : [])}::jsonb,
          ${JSON.stringify(Array.isArray(pr.challengesAndLearning) ? pr.challengesAndLearning : [])}::jsonb,
          ${String(pr.status || 'Active')}, ${String(pr.statusDetail || '')},
          ${String(pr.githubUrl || '')}, ${String(pr.liveUrl || '')}, ${String(pr.imageUrl || '')},
          ${Boolean(pr.featured)}, ${Number(pr.order ?? 0)}, ${pr.isPublic !== false}, NOW()
        )
        ON CONFLICT (id) DO NOTHING
      `;
    }
  }

  if (apply && sql && store.education) {
    const e = store.education;
    await sql`
      INSERT INTO education_profile (
        id, tenth_school_name, tenth_percentage, twelfth_school_name, twelfth_percentage,
        college_name, college_location, degree, duration, current_year, current_cgpa, updated_at
      ) VALUES (
        'main', ${String(e.tenthSchoolName || '')}, ${String(e.tenthPercentage || '')},
        ${String(e.twelfthSchoolName || '')}, ${String(e.twelfthPercentage || '')},
        ${String(e.collegeName || '')}, ${String(e.collegeLocation || 'Chennai, Tamil Nadu')},
        ${String(e.degree || '')}, ${String(e.duration || '')},
        ${String(e.currentYear || '')}, ${String(e.currentCgpa || '')}, NOW()
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }

  if (apply && sql && Array.isArray(store.semesters)) {
    for (const sem of store.semesters) {
      if (sem?.semesterNumber === undefined) continue;
      const semNum = Number(sem.semesterNumber);
      await sql`
        INSERT INTO semesters (semester_number, id, sgpa, is_public, updated_at)
        VALUES (${semNum}, ${String(sem.id || `sem-${semNum}`)}, ${String(sem.sgpa || '')}, ${sem.isPublic !== false}, NOW())
        ON CONFLICT (semester_number) DO NOTHING
      `;
    }
  }

  if (apply && sql && store.highlights) {
    await sql`
      INSERT INTO highlights (id, problems_solved, updated_at)
      VALUES ('main', ${store.highlights.problemsSolved}, NOW())
      ON CONFLICT (id) DO NOTHING
    `;
  }

  // 3. Resume (routed to public or private store by isPublic)
  if (store.resume?.filePath) {
    const isPublic = store.resume.isPublic === true;
    const access = resolveTargetBlobAccess('resume', isPublic);
    if (access === 'public') summary.documents.publicCount += 1;
    else summary.documents.privateCount += 1;

    const uploaded = await uploadLocalFileIfPresent({
      relativePath: store.resume.filePath,
      existingBlobUrl: store.resume.blobUrl,
      mimeType: store.resume.mimeType || 'application/pdf',
      access,
      apply,
    });
    if (uploaded.missingLocalFile) summary.documents.skippedMissingFiles += 1;

    if (apply && sql && !uploaded.missingLocalFile) {
      await sql`
        INSERT INTO portfolio_documents (
          doc_key, folder, blob_url, blob_access, file_path, file_name, mime_type, size_bytes, is_public, deleted, updated_at
        ) VALUES (
          'resume', 'resume', ${uploaded.blobUrl}, ${access}, ${uploaded.filePath},
          ${store.resume.fileName}, ${store.resume.mimeType || 'application/pdf'},
          ${uploaded.sizeBytes ?? store.resume.sizeBytes ?? 0}, ${isPublic}, FALSE, NOW()
        )
        ON CONFLICT (doc_key) DO NOTHING
      `;
    }
  }

  // 4. Profile Photo
  if (store.profilePhoto && !store.profilePhoto.deleted && store.profilePhoto.filePath) {
    const isPublic = store.profilePhoto.isPublic === true;
    const access = resolveTargetBlobAccess('profile-photo', isPublic);
    if (access === 'public') summary.documents.publicCount += 1;
    else summary.documents.privateCount += 1;

    const uploaded = await uploadLocalFileIfPresent({
      relativePath: store.profilePhoto.filePath,
      existingBlobUrl: store.profilePhoto.blobUrl,
      mimeType: store.profilePhoto.mimeType || 'image/jpeg',
      access,
      apply,
    });
    if (uploaded.missingLocalFile) summary.documents.skippedMissingFiles += 1;

    if (apply && sql && !uploaded.missingLocalFile) {
      await sql`
        INSERT INTO portfolio_documents (
          doc_key, folder, blob_url, blob_access, file_path, file_name, mime_type, size_bytes, is_public, deleted, updated_at
        ) VALUES (
          'profile-photo', 'profile-photo', ${uploaded.blobUrl}, ${access}, ${uploaded.filePath},
          ${store.profilePhoto.fileName}, ${store.profilePhoto.mimeType || 'image/jpeg'},
          ${uploaded.sizeBytes ?? store.profilePhoto.sizeBytes ?? 0}, ${isPublic}, FALSE, NOW()
        )
        ON CONFLICT (doc_key) DO NOTHING
      `;
    }
  }

  // 5. Marksheets (ALWAYS private store, is_public = FALSE)
  for (const [slotId, ms] of Object.entries(store.marksheets || {})) {
    summary.documents.privateCount += 1;
    const uploaded = await uploadLocalFileIfPresent({
      relativePath: ms.filePath,
      existingBlobUrl: ms.blobUrl,
      mimeType: ms.mimeType || 'application/pdf',
      access: 'private',
      apply,
    });
    if (uploaded.missingLocalFile) summary.documents.skippedMissingFiles += 1;

    if (apply && sql && !uploaded.missingLocalFile) {
      await sql`
        INSERT INTO portfolio_documents (
          doc_key, folder, blob_url, blob_access, file_path, file_name, mime_type, size_bytes, is_public, deleted, updated_at
        ) VALUES (
          ${`marksheet:${slotId}`}, 'marksheets', ${uploaded.blobUrl}, 'private', ${uploaded.filePath},
          ${ms.fileName}, ${ms.mimeType || 'application/pdf'},
          ${uploaded.sizeBytes ?? ms.sizeBytes ?? 0}, FALSE, FALSE, NOW()
        )
        ON CONFLICT (doc_key) DO NOTHING
      `;
    }
  }

  // 6. Credentials (Certificates, Achievements, Workshops)
  const credBuckets = [
    ...(store.credentials?.certificates || []),
    ...(store.credentials?.achievements || []),
    ...(store.credentials?.workshops || []),
  ];
  for (const item of credBuckets) {
    const folder =
      item.kind === 'certificate'
        ? 'certificates'
        : item.kind === 'achievement'
          ? 'achievements'
          : 'workshops';
    const isPublic = item.isPublic === true;
    const access = resolveTargetBlobAccess(folder, isPublic);
    if (item.filePath) {
      if (access === 'public') summary.credentials.publicFiles += 1;
      else summary.credentials.privateFiles += 1;
    }

    const uploaded = await uploadLocalFileIfPresent({
      relativePath: item.filePath,
      existingBlobUrl: item.blobUrl,
      mimeType: item.mimeType || 'application/pdf',
      access,
      apply,
    });
    if (uploaded.missingLocalFile) summary.documents.skippedMissingFiles += 1;

    if (apply && sql) {
      await sql`
        INSERT INTO credentials (
          id, kind, title, organization, date_label, category, entry_type, result, description,
          skills, credential_id, credential_url, blob_url, blob_access, file_path, file_name,
          mime_type, size_bytes, is_public, created_at, updated_at
        ) VALUES (
          ${item.id}, ${item.kind}, ${item.title}, ${item.organization}, ${item.dateLabel},
          ${item.category ?? null}, ${item.entryType ?? null}, ${item.result}, ${item.description},
          ${JSON.stringify(item.skills || [])}::jsonb, ${item.credentialId || ''},
          ${item.credentialUrl || ''}, ${uploaded.blobUrl}, ${access}, ${uploaded.filePath},
          ${item.fileName ?? null}, ${item.mimeType ?? null},
          ${uploaded.sizeBytes ?? item.sizeBytes ?? null}, ${isPublic},
          ${item.createdAt}::timestamptz, NOW()
        )
        ON CONFLICT (kind, id) DO NOTHING
      `;
    }
  }

  // 7. Contact messages & portfolio initialization marker
  if (apply && sql) {
    for (const msg of store.contactMessages || []) {
      await sql`
        INSERT INTO contact_messages (id, name, email, subject, message, created_at)
        VALUES (${msg.id}, ${msg.name}, ${msg.email}, ${msg.subject}, ${msg.message}, ${msg.createdAt}::timestamptz)
        ON CONFLICT (id) DO NOTHING
      `;
    }
    if (store.initialized || store.profile) {
      await sql`
        INSERT INTO portfolio_meta (id, initialized, initialized_at, updated_at)
        VALUES ('main', TRUE, NOW(), NOW())
        ON CONFLICT (id) DO UPDATE SET
          initialized = TRUE,
          initialized_at = COALESCE(portfolio_meta.initialized_at, NOW()),
          updated_at = NOW()
      `;
    }
  }

  console.log(
    JSON.stringify(
      {
        status: apply ? 'applied' : 'dry_run_ok',
        localFilesPreserved: true,
        summary,
      },
      null,
      2,
    ),
  );
}

runMigration().catch((err) => {
  console.error('Migration aborted:', err instanceof Error ? err.message : 'Unknown error');
  process.exitCode = 1;
});
