import { hash } from 'bcryptjs';
import {db} from '../lib/db';
import {settings,services,faqs} from '../lib/seed-data';
import {seedPhotography} from './seed-photography';
async function seed() {
  const seedEntry=(kind:string,key:string,data:object)=>db.entry.upsert({where:{kind_key:{kind,key}},update:{},create:{kind,key,data}});
  await seedEntry('settings','website',settings);
  await seedEntry('chatbot','settings',{name:'Zeni',welcome:'Hello, I’m Zeni from ZYNTEK. How can I help?',suggestions:['What services do you offer?','How do I book storage?','Connect me with the team'],voice:true,knowledge:[],retentionDays:30});
  await Promise.all(services.map(async service=>{
    const entry=await seedEntry('service',service.key,service);
    if(entry.data&&typeof entry.data==='object'&&!Array.isArray(entry.data)&&!entry.data.fallbackMedia) {
      await db.$executeRaw`UPDATE "Entry"
        SET data=jsonb_set(data,'{fallbackMedia}',to_jsonb(${service.fallbackMedia}::text))
        WHERE kind='service' AND key=${service.key} AND NOT data ? 'fallbackMedia'`;
    }
  }));
  await Promise.all(faqs.map(([title,answer],index)=>seedEntry('faq',String(index),{title,answer,sort:index,published:true})));
  await seedPhotography();
  const {ADMIN_EMAIL,ADMIN_PASSWORD}=process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    if(ADMIN_PASSWORD.length<12||Buffer.byteLength(ADMIN_PASSWORD)>72) throw Error('ADMIN_PASSWORD must be at least 12 characters and no more than 72 bytes.');
    const existing=await db.user.findUnique({where:{email:ADMIN_EMAIL.trim().toLowerCase()}});
    if(existing && existing.role!=='super-admin') throw Error('Admin email already belongs to another account.');
    if(!existing) await db.user.create({data:{email:ADMIN_EMAIL.trim().toLowerCase(),passwordHash:await hash(ADMIN_PASSWORD,12),name:'ZYNTEK Owner',role:'super-admin'}});
  }
}
seed().finally(()=>db.$disconnect());
