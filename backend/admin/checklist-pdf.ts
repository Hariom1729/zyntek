import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {z} from 'zod';
import {list} from '@backend/db/db';
import {getCmsModule} from './cms-modules';
import {mergePlaybooksWithCms} from '@shared/playbooks-data';
import {visuals} from '@shared/visuals';

export const checklistPdfInputSchema=z.object({
  title:z.string().trim().min(2).max(200),
  topic:z.string().trim().min(1).max(80).default('Operations'),
  checklistTitle:z.string().trim().min(2).max(200),
  items:z.array(z.object({
    label:z.string().trim().min(1).max(240),
    detail:z.string().trim().max(400).optional(),
    checked:z.boolean().default(false),
  })).min(1).max(60),
});

export const checklistPdfSlugRequestSchema=z.object({
  playbookSlug:z.string().trim().min(2).max(120),
  checkedIds:z.array(z.string().trim().max(80)).max(60).optional(),
});

export type ChecklistPdfInput=z.infer<typeof checklistPdfInputSchema>;

const plain=(value:unknown)=>String(value??'')
  .replaceAll('₹','INR ')
  .normalize('NFKD')
  .replace(/[^\x20-\x7e]/g,' ')
  .replace(/\s+/g,' ')
  .trim();

export async function resolveChecklistPdfInput(raw:unknown):Promise<ChecklistPdfInput> {
  if(raw&&typeof raw==='object'&&!Array.isArray(raw)&&typeof (raw as Record<string,unknown>).playbookSlug==='string') {
    const slugReq=checklistPdfSlugRequestSchema.parse(raw);
    const checkedSet=new Set(slugReq.checkedIds??[]);
    const [playbooksCms,blogRows]=await Promise.all([
      getCmsModule('seller_playbooks'),
      list('blog'),
    ]);
    const merged=mergePlaybooksWithCms(
      blogRows.filter(r=>r.active!==false).map(r=>({
        key:String(r.key??''),
        title:r.title?String(r.title):undefined,
        description:r.description?String(r.description):undefined,
        body:r.body?String(r.body):undefined,
        topic:r.topic?String(r.topic):undefined,
        contentType:r.contentType?String(r.contentType):undefined,
        updatedAt:r.updatedAt?String(r.updatedAt):undefined,
      })),
      visuals.fulfillment,
      playbooksCms.playbooks,
    );
    const match=merged.find(p=>p.slug===slugReq.playbookSlug);
    if(match) {
      return checklistPdfInputSchema.parse({
        title:match.title,
        topic:match.topic,
        checklistTitle:match.checklistTitle,
        items:match.checklist.map(item=>({
          label:item.label,
          detail:item.detail,
          checked:checkedSet.has(item.id),
        })),
      });
    }
  }
  return checklistPdfInputSchema.parse(raw);
}

export async function generateChecklistPdf(raw:unknown):Promise<Uint8Array> {
  const input=await resolveChecklistPdfInput(raw);
  const doc=await PDFDocument.create();
  const normal=await doc.embedFont(StandardFonts.Helvetica);
  const heavy=await doc.embedFont(StandardFonts.HelveticaBold);

  const dark=rgb(0.09,0.1,0.16);
  const muted=rgb(0.35,0.38,0.46);
  const indigo=rgb(0.31,0.27,0.9);
  const softFill=rgb(0.95,0.96,0.98);
  const borderCol=rgb(0.84,0.86,0.92);

  doc.setTitle(plain(input.checklistTitle));

  let page=doc.addPage([595,842]);
  let y=785;

  const ensureSpace=(needed:number)=>{
    if(y-needed<64) {
      page=doc.addPage([595,842]);
      page.drawRectangle({x:0,y:826,width:595,height:16,color:indigo});
      y=786;
    }
  };

  const drawWrapped=(text:string,font:typeof normal,size:number,x=48,maxWidth=495,col=dark,lineGap=5)=>{
    const words=plain(text).split(' ');
    let current='';
    for(const word of words) {
      const next=current?`${current} ${word}`:word;
      if(font.widthOfTextAtSize(next,size)>maxWidth&&current) {
        ensureSpace(size+lineGap);
        page.drawText(current,{x,y,font,size,color:col});
        y-=size+lineGap;
        current=word;
      } else {
        current=next;
      }
    }
    if(current) {
      ensureSpace(size+lineGap);
      page.drawText(current,{x,y,font,size,color:col});
      y-=size+lineGap;
    }
  };

  // Top accent strip + branding header
  page.drawRectangle({x:0,y:824,width:595,height:18,color:indigo});
  drawWrapped('ZYNTEK LOGISTICS · SELLER OPERATIONS PLAYBOOK',heavy,10,48,495,indigo,6);
  drawWrapped(input.checklistTitle,heavy,20,48,495,dark,7);
  drawWrapped(`Playbook: ${input.title} · Topic: ${input.topic}`,normal,10,48,495,muted,8);

  const doneCount=input.items.filter(item=>item.checked).length;
  const pct=Math.round((doneCount/input.items.length)*100);
  ensureSpace(36);
  page.drawRectangle({x:48,y:y-24,width:499,height:26,color:softFill,borderColor:borderCol,borderWidth:1});
  page.drawText(`Readiness Progress: ${doneCount} of ${input.items.length} items completed (${pct}%)`,{
    x:58,
    y:y-15,
    font:heavy,
    size:10.5,
    color:dark,
  });
  y-=42;

  for(let idx=0;idx<input.items.length;idx++) {
    const item=input.items[idx];
    ensureSpace(46);
    const boxX=48;
    const boxY=y-11;
    page.drawRectangle({
      x:boxX,
      y:boxY,
      width:12,
      height:12,
      color:item.checked?indigo:rgb(1,1,1),
      borderColor:item.checked?indigo:borderCol,
      borderWidth:1.2,
    });
    if(item.checked) {
      page.drawText('X',{x:boxX+2.6,y:boxY+2.4,font:heavy,size:8.5,color:rgb(1,1,1)});
    }
    drawWrapped(`${idx+1}. ${item.label}`,heavy,11,boxX+20,475,dark,4);
    if(item.detail) {
      drawWrapped(item.detail,normal,9.5,boxX+20,475,muted,5);
    }
    y-=6;
  }

  ensureSpace(28);
  y-=8;
  drawWrapped(
    `Generated on ${new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'Asia/Kolkata'}).format(new Date())} IST · zyntek.in`,
    normal,
    8.5,
    48,
    495,
    muted,
    4,
  );

  return doc.save();
}
