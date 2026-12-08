import EmbeddedPostgres from 'embedded-postgres';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
const databaseDir = resolve(process.env.ZYNTEK_PGDATA || 'data/postgres');
const pg = new EmbeddedPostgres({
  databaseDir, user:'zyntek', password:'zyntek-local', port:54329,
  initdbFlags:['--auth-host=scram-sha-256','--auth-local=trust'],
  postgresFlags:['-h','127.0.0.1'], persistent:true,
});
if (!existsSync(resolve(databaseDir,'PG_VERSION'))) await pg.initialise();
await pg.start();
try { await pg.createDatabase('zyntek'); }
catch (error) { if (error.code !== '42P04') throw error; }
console.log('Local PostgreSQL listening on 127.0.0.1:54329');
const keepAlive = setInterval(() => {}, 60000);
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, async () => {
  clearInterval(keepAlive);
  await pg.stop();
});
