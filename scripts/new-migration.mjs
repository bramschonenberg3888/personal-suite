// Writes the SQL that would bring the database in DATABASE_URL up to prisma/schema.prisma,
// without applying it. Review the file, then run `bun db:migrate`.
import { execSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';

const name = process.argv[2];
if (!name || !/^[a-z0-9_]+$/.test(name)) {
  console.error('Usage: bun db:migration:new <snake_case_name>');
  process.exit(1);
}

const migrationsDir = path.join('prisma', 'migrations');
const next = readdirSync(migrationsDir).filter((f) => /^\d+_/.test(f)).length;
const dir = path.join(migrationsDir, `${next}_${name}`);
mkdirSync(dir);

// name is validated above, so the command string is safe to pass to the shell
execSync(
  `bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script -o ${path.join(dir, 'migration.sql')}`,
  { stdio: 'inherit' }
);
console.log(`Wrote ${path.join(dir, 'migration.sql')}. Review it, then apply with: bun db:migrate`);
