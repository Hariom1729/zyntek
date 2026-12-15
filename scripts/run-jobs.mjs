import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

function isTsxLoaded() {
  return process.execArgv.some((arg) => arg.includes('tsx'));
}

async function main() {
  // Allow invoking `node scripts/run-jobs.mjs` directly by re-execing under tsx when needed.
  if (!isTsxLoaded() && !process.argv.includes('--http')) {
    execFileSync(
      process.execPath,
      ['--env-file-if-exists=.env', '--import', 'tsx', process.argv[1], ...process.argv.slice(2)],
      { stdio: 'inherit' },
    );
    return;
  }

  if (process.argv.includes('--http')) {
    const base = (process.env.APP_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
    const secret = process.env.CRON_SECRET || process.env.JOB_SECRET || '';
    if (!secret) {
      console.error(JSON.stringify({ ok: false, error: 'Missing CRON_SECRET or JOB_SECRET for --http run' }));
      process.exitCode = 1;
      return;
    }
    const res = await fetch(`${base}/api/internal/cron/run`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}` },
    });
    const body = await res.text();
    console.log(body);
    if (!res.ok) process.exitCode = 1;
    return;
  }

  const { db } = await import('../backend/db/db');
  const { runAllMaintenanceJobs } = await import('../backend/ops/jobs');
  try {
    const report = await runAllMaintenanceJobs();
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    process.exit(1);
  });
}
