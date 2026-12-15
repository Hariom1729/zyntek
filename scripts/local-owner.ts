import {randomBytes} from 'node:crypto';
import {access,writeFile} from 'node:fs/promises';
import {hashPassword} from '@backend/db/crypto';
import {db} from '@backend/db/db';
async function setup() {
  if (!/^postgresql:\/\/zyntek:zyntek-local@127\.0\.0\.1:54329\/zyntek$/.test(process.env.DATABASE_URL??'')) {
    throw new Error('This command is for the isolated local preview database only.');
  }
  const credentialPath='data/local-owner.txt';
  if(await access(credentialPath).then(()=>true,()=>false)) throw Error('Preview credentials already exist in data/local-owner.txt.');
  const email='owner@zyntek.example',password=randomBytes(24).toString('hex');
  const existing=await db.user.findUnique({where:{email}});
  if(existing?.role==='customer') throw Error('The preview email is already in use.');
  const passwordHash=await hashPassword(password);
  await db.user.upsert({where:{email},create:{email,name:'ZYNTEK Owner',role:'super-admin',passwordHash},
    update:{passwordHash}});
  await writeFile(credentialPath,'Email: '+email+'\nPassword: '+password+'\n',{mode:0o600,flag:'wx'});
  console.log('Preview credentials saved in data/local-owner.txt');
}
setup().finally(()=>db.$disconnect());
