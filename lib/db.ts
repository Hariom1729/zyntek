import { Prisma, PrismaClient } from '@prisma/client';
const globalDb = globalThis as typeof globalThis & { db?: PrismaClient };
export const db = globalDb.db ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalDb.db = db;
export type Store = typeof db | Prisma.TransactionClient;
export type RecordData = Record<string, any>;
export function flatten(entry: {key:string;kind:string;data:unknown;ownerId:string|null;createdAt:Date;updatedAt:Date}) {
  return {...entry.data as RecordData, key:entry.key, kind:entry.kind, ownerId:entry.ownerId, createdAt:entry.createdAt.toISOString(), updatedAt:entry.updatedAt.toISOString()};
}
export type Row = ReturnType<typeof flatten> & RecordData;
export async function list(kind:string, client:Store=db, ownerId?:string):Promise<Row[]> {
  return (await client.entry.findMany({where:{kind,ownerId},orderBy:{createdAt:'desc'}})).map(flatten);
}
export async function get(kind:string,key:string,client:Store=db):Promise<Row|null> {
  const row=await client.entry.findUnique({where:{kind_key:{kind,key}}});
  return row && flatten(row);
}
export async function save(client:Store,kind:string,key:string,data:RecordData,ownerId?:string|null):Promise<Row> {
  const json=JSON.parse(JSON.stringify(data)) as Prisma.InputJsonValue;
  return flatten(await client.entry.upsert({
    where:{kind_key:{kind,key}},create:{kind,key,data:json,ownerId},update:{data:json,ownerId},
  }));
}
export const active = (row:Row) => row.published === true && row.archived !== true;
export const sorted = (rows:Row[]) => rows.toSorted((a,b)=>(a.sort??0)-(b.sort??0));
export function transaction<T>(work:(client:Prisma.TransactionClient)=>Promise<T>) {
  return db.$transaction(async client=>{
    await client.$executeRaw`SELECT pg_advisory_xact_lock(172746501)`;
    return work(client);
  },{timeout:12000,maxWait:12000});
}
