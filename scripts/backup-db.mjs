// Dumps the personal_suite database, proves the dump restores, then prunes old dumps.
//   node scripts/backup-db.mjs                 dump + restore check + retention
//   node scripts/backup-db.mjs --verify-latest restore check of the newest dump only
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

const CONTAINER = 'personal-suite-db';
const DB = 'personal_suite';
const CHECK_DB = 'personal_suite_restore_check'; // throwaway; the only database this script ever drops
const PG_USER = 'postgres';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const backupDir = path.join(root, 'backups', 'auto');
const logFile = path.join(root, 'backups', 'backup.log');

function log(message) {
  const line = `${new Date().toISOString()} ${message}`;
  console.log(line);
  mkdirSync(path.dirname(logFile), { recursive: true });
  appendFileSync(logFile, line + '\n');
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

function tableCounts(db) {
  const counts = {};
  for (const table of psql(db, "select tablename from pg_tables where schemaname='public'")
    .split('\n')
    .filter(Boolean)) {
    if (!/^[A-Za-z0-9_]+$/.test(table)) throw new Error(`Unexpected table name: ${table}`);
    counts[table] = Number(psql(db, `select count(*) from "${table}"`));
  }
  return counts;
}

function dump(target) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', ['exec', CONTAINER, 'pg_dump', '-U', PG_USER, '-Fc', DB]);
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
  const live = tableCounts(DB);
  psql('postgres', `drop database if exists ${CHECK_DB}`);
  psql('postgres', `create database ${CHECK_DB}`);
  try {
    const restore = docker(
      ['pg_restore', '-U', PG_USER, '-d', CHECK_DB, '--exit-on-error'],
      readFileSync(file)
    );
    if (restore.code !== 0) throw new Error(`pg_restore failed: ${restore.err}`);

    const restored = tableCounts(CHECK_DB);
    const problems = [];
    for (const [table, count] of Object.entries(live)) {
      if (!(table in restored)) problems.push(`${table} missing in restore`);
      else if (restored[table] !== count)
        problems.push(`${table}: live ${count}, restored ${restored[table]}`);
    }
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
    if (!latest) throw new Error('No backups found in backups/auto');
    const started = Date.now();
    const summary = verifyRestore(path.join(backupDir, latest));
    log(
      `restore check OK for ${latest}: ${summary} (restore took ${((Date.now() - started) / 1000).toFixed(1)}s)`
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
    `backup OK: ${name} (${(statSync(final).size / 1024).toFixed(0)} KB), restore check: ${summary}`
  );

  const copyDir = process.env.BACKUP_COPY_DIR;
  if (copyDir) {
    mkdirSync(copyDir, { recursive: true });
    copyFileSync(final, path.join(copyDir, name));
    log(`copied to ${copyDir}`);
  }

  for (const old of selectToDelete(listBackups())) {
    rmSync(path.join(backupDir, old));
    log(`pruned ${old}`);
  }
}

main().catch((error) => {
  log(`backup FAILED: ${error.message}`);
  process.exit(1);
});
