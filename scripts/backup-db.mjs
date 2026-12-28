// Dumps the personal_suite database, proves the dump restores, then prunes old dumps.
//   node scripts/backup-db.mjs                 dump + restore check + retention
//   node scripts/backup-db.mjs --verify-latest restore check of the newest dump only
//   add --hosted to back up the hosted database (HOSTED_DATABASE_URL, a direct non-pooled URL)
//   into backups/hosted instead; the restore check still runs in the local container.
// Set BACKUP_COPY_DIR (e.g. a OneDrive folder) to also copy each dump to a second location.
import { spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BACKUP_PATTERN, selectToDelete } from './backup-retention.mjs';
import { COUNTS_SQL, compareCounts, parseCounts } from './backup-helpers.mjs';

const CONTAINER = 'personal-suite-db';
const DB = 'personal_suite';
const CHECK_DB = 'personal_suite_restore_check'; // throwaway; the only database this script ever drops
const PG_USER = 'postgres';
// Client for the hosted database; its major version must be >= the server's (Neon runs 16) and
// <= the local container's, or pg_restore there can't read the dump.
const HOSTED_CLIENT_IMAGE = 'postgres:16-alpine';

const hosted = process.argv.includes('--hosted');
const label = hosted ? 'hosted ' : '';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const backupDir = path.join(root, 'backups', hosted ? 'hosted' : 'auto');
const logFile = path.join(root, 'backups', 'backup.log');

function log(message) {
  const line = `${new Date().toISOString()} ${message}`;
  console.log(line);
  mkdirSync(path.dirname(logFile), { recursive: true });
  appendFileSync(logFile, line + '\n');
}

// The URL is passed to the container by name, so it never appears in a command line.
function hostedClient(shellCommand, extraEnv = {}) {
  if (!process.env.HOSTED_DATABASE_URL) {
    throw new Error(
      'HOSTED_DATABASE_URL is not set (use the direct, non-pooled connection string)'
    );
  }
  const names = ['HOSTED_DATABASE_URL', ...Object.keys(extraEnv)].flatMap((n) => ['-e', n]);
  return {
    args: ['run', '--rm', ...names, HOSTED_CLIENT_IMAGE, 'sh', '-c', shellCommand],
    env: { ...process.env, ...extraEnv },
  };
}

function docker(args, input) {
  const result = spawnSync('docker', ['exec', ...(input ? ['-i'] : []), CONTAINER, ...args], {
    input,
    maxBuffer: 1 << 28,
  });
  if (result.error) throw result.error;
  return {
    code: result.status,
    out: result.stdout.toString().trim(),
    err: result.stderr.toString().trim(),
  };
}

function psql(db, sql) {
  const r = docker(['psql', '-U', PG_USER, '-d', db, '-v', 'ON_ERROR_STOP=1', '-Atc', sql]);
  if (r.code !== 0) throw new Error(`psql failed on ${db}: ${r.err}`);
  return r.out;
}

function liveCounts() {
  if (!hosted) return parseCounts(psql(DB, COUNTS_SQL));
  const { args, env } = hostedClient('psql "$HOSTED_DATABASE_URL" -v ON_ERROR_STOP=1 -Atc "$SQL"', {
    SQL: COUNTS_SQL,
  });
  const result = spawnSync('docker', args, { env, maxBuffer: 1 << 24 });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`psql failed on the hosted database: ${result.stderr.toString().trim()}`);
  }
  return parseCounts(result.stdout.toString());
}

function dump(target) {
  return new Promise((resolve, reject) => {
    // --no-owner/--no-privileges: the hosted role doesn't exist in the local restore-check database
    const { args, env } = hosted
      ? hostedClient('pg_dump -Fc --no-owner --no-privileges "$HOSTED_DATABASE_URL"')
      : { args: ['exec', CONTAINER, 'pg_dump', '-U', PG_USER, '-Fc', DB], env: process.env };
    const child = spawn('docker', args, { env });
    const out = createWriteStream(target);
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d));
    child.stdout.pipe(out);
    child.on('error', reject);
    child.on('close', (code) => {
      out.end(() =>
        code === 0 ? resolve() : reject(new Error(`pg_dump exited ${code}: ${stderr.trim()}`))
      );
    });
  });
}

function verifyRestore(file) {
  const live = liveCounts();
  psql('postgres', `drop database if exists ${CHECK_DB}`);
  psql('postgres', `create database ${CHECK_DB}`);
  try {
    // Neon adds a pg_attver column option that plain Postgres rejects, so hosted dumps are
    // replayed as SQL with just those lines removed.
    const restoreArgs = hosted
      ? [
          'sh',
          '-c',
          String.raw`set -o pipefail; pg_restore --no-owner -f - | grep -Ev '^ALTER TABLE ONLY .* SET \(pg_attver=[0-9]+\);$' | psql -U ${PG_USER} -d ${CHECK_DB} -q -v ON_ERROR_STOP=1 -o /dev/null`,
        ]
      : ['pg_restore', '-U', PG_USER, '-d', CHECK_DB, '--exit-on-error'];
    const restore = docker(restoreArgs, readFileSync(file));
    if (restore.code !== 0) throw new Error(`pg_restore failed: ${restore.err}`);

    const restored = parseCounts(psql(CHECK_DB, COUNTS_SQL));
    const problems = compareCounts(live, restored);
    if (problems.length) {
      throw new Error(
        `restore differs from live (a write during the backup can cause this; run again): ${problems.join('; ')}`
      );
    }
    const rows = Object.values(restored).reduce((a, b) => a + b, 0);
    return `${Object.keys(restored).length} tables, ${rows} rows`;
  } finally {
    psql('postgres', `drop database if exists ${CHECK_DB}`);
  }
}

function listBackups() {
  return existsSync(backupDir) ? readdirSync(backupDir).filter((n) => BACKUP_PATTERN.test(n)) : [];
}

async function main() {
  if (process.argv.includes('--verify-latest')) {
    const latest = listBackups().sort().at(-1);
    if (!latest) throw new Error(`No backups found in ${path.relative(root, backupDir)}`);
    const started = Date.now();
    const summary = verifyRestore(path.join(backupDir, latest));
    log(
      `${label}restore check OK for ${latest}: ${summary} (restore took ${((Date.now() - started) / 1000).toFixed(1)}s)`
    );
    return;
  }

  mkdirSync(backupDir, { recursive: true });
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, '')
    .replace('T', '-');
  const name = `${DB}-${stamp}.dump`;
  const final = path.join(backupDir, name);
  const partial = `${final}.partial`;

  try {
    await dump(partial);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
  if (statSync(partial).size === 0) {
    rmSync(partial, { force: true });
    throw new Error('pg_dump produced an empty file');
  }
  renameSync(partial, final);

  const summary = verifyRestore(final);
  log(
    `${label}backup OK: ${name} (${(statSync(final).size / 1024).toFixed(0)} KB), restore check: ${summary}`
  );

  const copyDir = process.env.BACKUP_COPY_DIR;
  if (copyDir) {
    const target = hosted ? path.join(copyDir, 'hosted') : copyDir;
    mkdirSync(target, { recursive: true });
    copyFileSync(final, path.join(target, name));
    log(`copied to ${target}`);
  }

  for (const old of selectToDelete(listBackups())) {
    rmSync(path.join(backupDir, old));
    log(`pruned ${old}`);
  }
}

main().catch((error) => {
  log(`${label}backup FAILED: ${error.message}`);
  process.exit(1);
});
