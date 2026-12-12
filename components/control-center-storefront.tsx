'use client';

import {useMemo,useState} from 'react';
import {Archive,ArrowUpRight,History,Plus,Save,Search,SlidersHorizontal,Tag,Trash2} from 'lucide-react';
import type {AuditRow,ControlCenterPermissions} from '@/lib/control-center';
import type {SiteConfig} from '@/lib/site-config-shared';
import {rupees} from '@/lib/space-shared';
import {AdminDrawer} from './admin-drawer';
import {post,Status,useJob} from './interactive';

type AnyRow=Record<string,any>;
type SubTab='hero'|'categories'|'blocks'|'coupons'|'faqs'|'testimonials'|'contact-legal';

export function StorefrontManager({
  initialWebsite,
  initialSiteConfig,
  initialCategories=[],
  defaultGroups=[],
  initialCoupons,
  initialFaqs,
  initialTestimonials,
  initialLegal,
  permissions,
  onSiteConfigSaved,
  onMutated,
}:{
  initialWebsite:AnyRow;
  initialSiteConfig?:SiteConfig;
  initialCategories?:AnyRow[];
  defaultGroups?:{key:string;title:string;description:string}[];
  initialCoupons:AnyRow[];
  initialFaqs:AnyRow[];
  initialTestimonials:AnyRow[];
  initialLegal:AnyRow[];
  permissions:ControlCenterPermissions;
  onSiteConfigSaved?:(next:SiteConfig)=>void;
  onMutated:()=>void;
}) {
  const [subTab,setSubTab]=useState<SubTab>('hero');
  const [announcementEnabled,setAnnouncementEnabled]=useState<boolean>(Boolean(initialSiteConfig?.storefront?.announcementEnabled));
  const [announcementLink,setAnnouncementLink]=useState<string>(initialSiteConfig?.storefront?.announcementLink??'/warehouse-booking');
  const [announcementCta,setAnnouncementCta]=useState<string>(initialSiteConfig?.storefront?.announcementCta??'Book a Slot');
  const [authorityStats,setAuthorityStats]=useState(initialSiteConfig?.storefront?.authorityStats??[]);
  const [growthSteps,setGrowthSteps]=useState(initialSiteConfig?.storefront?.growthSteps??[]);
  const [trustPillars,setTrustPillars]=useState(initialSiteConfig?.storefront?.trustPillars??[]);
  const [categories,setCategories]=useState<AnyRow[]>(()=>{
    const map=new Map(initialCategories.map(c=>[c.key,c]));
    return defaultGroups.map((g,idx)=>({
      key:g.key,
      title:map.get(g.key)?.title??g.title,
      description:map.get(g.key)?.description??g.description,
      published:map.get(g.key)?.published!==false,
      sort:Number(map.get(g.key)?.sort??idx*10),
    }));
  });

  // Website settings state
  const [site,setSite]=useState<AnyRow>({
    brand:initialWebsite.brand??'ZYNTEK',
    logo:initialWebsite.logo??'',
    phone:initialWebsite.phone??'',
    email:initialWebsite.email??'',
    address:initialWebsite.address??'',
    whatsapp:initialWebsite.whatsapp??'',
    gst:initialWebsite.gst??'',
    hero:initialWebsite.hero??'/warehouse.jpg',
    heroAlt:initialWebsite.heroAlt??'Warehouse racks',
    headline:initialWebsite.headline??'',
    description:initialWebsite.description??'',
    announcement:initialWebsite.announcement??'',
    primaryCTA:initialWebsite.primaryCTA??'Book a Warehouse Slot',
    primaryCTALink:initialWebsite.primaryCTALink??'/warehouse-booking',
    secondaryCTA:initialWebsite.secondaryCTA??'Talk to an Expert',
    secondaryCTALink:initialWebsite.secondaryCTALink??'/contact',
    showPlatforms:initialWebsite.showPlatforms!==false,
    heroSlides:Array.isArray(initialWebsite.heroSlides)?initialWebsite.heroSlides:[],
    trust:initialWebsite.trust??'',
    finalHeadline:initialWebsite.finalHeadline??'',
    about:initialWebsite.about??'',
    platforms:Array.isArray(initialWebsite.platforms)?initialWebsite.platforms:[],
    steps:Array.isArray(initialWebsite.steps)?initialWebsite.steps:[],
    benefits:Array.isArray(initialWebsite.benefits)?initialWebsite.benefits:[],
    statistics:Array.isArray(initialWebsite.statistics)?initialWebsite.statistics:[],
    socials:Array.isArray(initialWebsite.socials)?initialWebsite.socials:[],
    footerLinks:Array.isArray(initialWebsite.footerLinks)?initialWebsite.footerLinks:[],
  });

  // Lists
  const [coupons,setCoupons]=useState<AnyRow[]>(initialCoupons);
  const [faqs,setFaqs]=useState<AnyRow[]>(initialFaqs);
  const [testimonials,setTestimonials]=useState<AnyRow[]>(initialTestimonials);
  const [legalRows,setLegalRows]=useState<AnyRow[]>(initialLegal);

  const [drawerKind,setDrawerKind]=useState<'coupon'|'faq'|'testimonial'|'legal'|null>(null);
  const [drawerMode,setDrawerMode]=useState<'new'|'edit'>('edit');
  const [drawerForm,setDrawerForm]=useState<AnyRow|null>(null);
  const [drawerBaseline,setDrawerBaseline]=useState('');
  const [search,setSearch]=useState('');

  const job=useJob();

  async function saveWebsiteSettings() {
    if(!permissions.settings)return;
    await job.run(async()=>{
      const payload={
        ...site,
        heroSlides:(site.heroSlides??[]).filter((s:AnyRow)=>s?.src?.trim()&&s?.alt?.trim()),
        footerLinks:(site.footerLinks??[]).filter((l:AnyRow)=>l?.label?.trim()&&l?.url?.trim()),
      };
      const saved=await post('admin/settings',{key:'website',patch:true,data:payload});
      setSite(prev=>({...prev,...saved}));
      if(initialSiteConfig) {
        const nextCfg=await post('admin/site-config',{
          partial:true,
          data:{
            storefront:{
              announcementEnabled,
              announcementText:String(site.announcement||'').trim()||'End-to-end marketplace management and warehouse fulfillment.',
              announcementLink:announcementLink.trim()||'/warehouse-booking',
              announcementCta:announcementCta.trim()||'Book a Slot',
              authorityStats,
              growthSteps,
              trustPillars,
            },
          },
        }) as SiteConfig;
        onSiteConfigSaved?.(nextCfg);
      }
      onMutated();
      return 'Website storefront settings & announcement bar published live.';
    });
  }

  async function saveCategory(cat:AnyRow) {
    if(!permissions.category)return;
    await job.run(async()=>{
      await post('admin/category',{
        key:cat.key,
        data:{
          title:String(cat.title||'').trim(),
          description:String(cat.description||'').trim(),
          published:cat.published!==false,
          sort:Number(cat.sort)||0,
        },
      });
      onMutated();
      return `Saved featured category "${cat.title}".`;
    });
  }

  async function saveHomepageBlocks() {
    if(!permissions.settings)return;
    await job.run(async()=>{
      const nextCfg=await post('admin/site-config',{
        partial:true,
        data:{
          storefront:{
            authorityStats,
            growthSteps,
            trustPillars,
          },
        },
      }) as SiteConfig;
      onSiteConfigSaved?.(nextCfg);
      onMutated();
      return 'Homepage stats, growth framework, and trust pillars published live.';
    });
  }

  function openEditor(kind:'coupon'|'faq'|'testimonial'|'legal',row?:AnyRow) {
    setDrawerKind(kind);
    if(!row){
      setDrawerMode('new');
      const blank=kind==='coupon'?{key:'',type:'percent',value:10,minimum:500,applies:'all',expires:'',usageLimit:0,published:true}
        :kind==='faq'?{key:'faq-'+Date.now(),title:'',answer:'',published:true,sort:faqs.length+1}
        :kind==='testimonial'?{key:'story-'+Date.now(),title:'',company:'',industry:'',rating:5,quote:'',image:'',published:true,sort:testimonials.length+1}
        :{key:'',title:'',body:'',published:true};
      setDrawerForm(blank);
      setDrawerBaseline(JSON.stringify(blank));
    } else {
      setDrawerMode('edit');
      const copy={...row};
      setDrawerForm(copy);
      setDrawerBaseline(JSON.stringify(copy));
    }
  }

  async function saveDrawerRecord() {
    if(!drawerForm||!drawerKind)return;
    const isNew=drawerMode==='new';
    const key=String(drawerForm.key||'').trim()||(drawerKind==='coupon'?String(drawerForm.code||'').trim().toUpperCase():`${drawerKind}-${Date.now()}`);
    if(!key)return;
    await job.run(async()=>{
      let data:AnyRow={};
      if(drawerKind==='coupon'){
        data={
          type:drawerForm.type==='fixed'?'fixed':'percent',
          value:Number(drawerForm.value)||0,
          minimum:Number(drawerForm.minimum)||0,
          applies:drawerForm.applies||'all',
          ...(drawerForm.expires?{expires:drawerForm.expires}:{}),
          usageLimit:Math.max(0,Math.round(Number(drawerForm.usageLimit)||0)),
          published:Boolean(drawerForm.published),
        };
      } else if(drawerKind==='faq'){
        data={title:String(drawerForm.title||'').trim(),answer:String(drawerForm.answer||'').trim(),sort:Number(drawerForm.sort)||0,published:Boolean(drawerForm.published)};
      } else if(drawerKind==='testimonial'){
        data={title:String(drawerForm.title||'').trim(),company:String(drawerForm.company||'').trim(),industry:String(drawerForm.industry||'').trim(),
          rating:Math.min(5,Math.max(1,Number(drawerForm.rating)||5)),quote:String(drawerForm.quote||'').trim(),
          ...(drawerForm.image?{image:String(drawerForm.image).trim()}:{}),sort:Number(drawerForm.sort)||0,published:Boolean(drawerForm.published)};
      } else {
        data={title:String(drawerForm.title||'').trim(),body:String(drawerForm.body||'').trim(),published:Boolean(drawerForm.published)};
      }
      const saved=await post('admin/'+drawerKind,{key,patch:!isNew,data});
      if(drawerKind==='coupon')setCoupons(list=>isNew?[saved,...list]:list.map(r=>r.key===key?{...r,...saved}:r));
      if(drawerKind==='faq')setFaqs(list=>isNew?[saved,...list]:list.map(r=>r.key===key?{...r,...saved}:r));
      if(drawerKind==='testimonial')setTestimonials(list=>isNew?[saved,...list]:list.map(r=>r.key===key?{...r,...saved}:r));
      if(drawerKind==='legal')setLegalRows(list=>list.some(r=>r.key===key)?list.map(r=>r.key===key?{...r,...saved}:r):[...list,saved]);
      setDrawerBaseline(JSON.stringify(drawerForm));
      setDrawerKind(null);
      onMutated();
      return `Saved ${drawerKind} (${key}).`;
    });
  }

  async function toggleQuickPublish(kind:'coupon'|'faq'|'testimonial',row:AnyRow) {
    await job.run(async()=>{
      const saved=await post('admin/'+kind,{key:row.key,patch:true,data:{published:!row.published}});
      if(kind==='coupon')setCoupons(list=>list.map(r=>r.key===row.key?{...r,...saved}:r));
      if(kind==='faq')setFaqs(list=>list.map(r=>r.key===row.key?{...r,...saved}:r));
      if(kind==='testimonial')setTestimonials(list=>list.map(r=>r.key===row.key?{...r,...saved}:r));
      onMutated();
      return `${row.key} is now ${saved.published?'published':'draft'}.`;
    });
  }

  async function archiveRecord(kind:'coupon'|'faq'|'testimonial',key:string) {
    if(!window.confirm(`Archive ${key}?`))return;
    await job.run(async()=>{
      await post('admin/'+kind,{key,archive:true});
      if(kind==='coupon')setCoupons(list=>list.filter(r=>r.key!==key));
      if(kind==='faq')setFaqs(list=>list.filter(r=>r.key!==key));
      if(kind==='testimonial')setTestimonials(list=>list.filter(r=>r.key!==key));
      setDrawerKind(null);
      onMutated();
      return `Archived ${key}.`;
    });
  }

  const drawerDirty=drawerForm!==null&&JSON.stringify(drawerForm)!==drawerBaseline;
  const q=search.trim().toLowerCase();

  return <section className="cc-section">
    <div className="cc-subtabs" role="tablist" aria-label="Storefront content sections">
      <button type="button" role="tab" aria-selected={subTab==='hero'} onClick={()=>setSubTab('hero')}>Homepage &amp; Announcement</button>
      <button type="button" role="tab" aria-selected={subTab==='categories'} onClick={()=>setSubTab('categories')}>Featured Categories ({categories.length})</button>
      <button type="button" role="tab" aria-selected={subTab==='blocks'} onClick={()=>setSubTab('blocks')}>Homepage Blocks</button>
      <button type="button" role="tab" aria-selected={subTab==='coupons'} onClick={()=>setSubTab('coupons')}>Coupons ({coupons.length})</button>
      <button type="button" role="tab" aria-selected={subTab==='faqs'} onClick={()=>setSubTab('faqs')}>FAQs ({faqs.length})</button>
      <button type="button" role="tab" aria-selected={subTab==='testimonials'} onClick={()=>setSubTab('testimonials')}>Testimonials ({testimonials.length})</button>
      <button type="button" role="tab" aria-selected={subTab==='contact-legal'} onClick={()=>setSubTab('contact-legal')}>Contact, Footer &amp; Legal</button>
    </div>

    <Status job={job}/>

    {subTab==='hero'&&<div className="panel cc-card form">
      <div className="cc-card-head">
        <div>
          <h3>Homepage Hero, CTAs &amp; Platform Strip</h3>
          <small>Controls live headline, announcements, action links, marketplace strip, and custom hero slides.</small>
        </div>
        <div className="actions">
          <a className="button secondary small" href="/" target="_blank" rel="noopener noreferrer">View Live Site <ArrowUpRight size={14}/></a>
          {permissions.settings&&<button type="button" className="button small" disabled={job.busy} onClick={()=>void saveWebsiteSettings()}>
            <Save size={14}/> {job.busy?'Saving…':'Publish changes'}
          </button>}
        </div>
      </div>

      <div className="cc-subpanel">
        <div className="cc-subpanel-head">
          <strong>Live Top Announcement Bar</strong>
          <label className="inline-label">
            <input type="checkbox" disabled={!permissions.settings} checked={announcementEnabled}
              onChange={e=>setAnnouncementEnabled(e.target.checked)}/>
            Show Announcement Bar on Public Site
          </label>
        </div>
        <div className="split">
          <label>Announcement Message<input disabled={!permissions.settings} value={site.announcement} onChange={e=>setSite({...site,announcement:e.target.value})}/></label>
          <label>CTA Label<input disabled={!permissions.settings} value={announcementCta} onChange={e=>setAnnouncementCta(e.target.value)}/></label>
          <label>CTA Link<input disabled={!permissions.settings} value={announcementLink} onChange={e=>setAnnouncementLink(e.target.value)}/></label>
        </div>
      </div>

      <div className="split">
        <label>Hero Headline *<input disabled={!permissions.settings} value={site.headline} onChange={e=>setSite({...site,headline:e.target.value})}/></label>
        <label>Hero Fallback Image URL<input disabled={!permissions.settings} value={site.hero} onChange={e=>setSite({...site,hero:e.target.value})}/></label>
      </div>
      <label>Hero Subheadline / Description<textarea rows={2} disabled={!permissions.settings} value={site.description} onChange={e=>setSite({...site,description:e.target.value})}/></label>
      <div className="split">
        <label>Primary CTA Label<input disabled={!permissions.settings} value={site.primaryCTA} onChange={e=>setSite({...site,primaryCTA:e.target.value})}/></label>
        <label>Primary CTA Link<input disabled={!permissions.settings} value={site.primaryCTALink} onChange={e=>setSite({...site,primaryCTALink:e.target.value})}/></label>
        <label>Secondary CTA Label<input disabled={!permissions.settings} value={site.secondaryCTA} onChange={e=>setSite({...site,secondaryCTA:e.target.value})}/></label>
        <label>Secondary CTA Link<input disabled={!permissions.settings} value={site.secondaryCTALink} onChange={e=>setSite({...site,secondaryCTALink:e.target.value})}/></label>
      </div>
      <div className="split">
        <label>Bottom CTA Headline<input disabled={!permissions.settings} value={site.finalHeadline} onChange={e=>setSite({...site,finalHeadline:e.target.value})}/></label>
        <label>Hero Fallback Image URL<input disabled={!permissions.settings} value={site.hero} onChange={e=>setSite({...site,hero:e.target.value})}/></label>
      </div>

      <div className="cc-subpanel">
        <div className="cc-subpanel-head">
          <strong>Marketplace Platform Strip</strong>
          <label className="inline-label">
            <input type="checkbox" disabled={!permissions.settings} checked={site.showPlatforms}
              onChange={e=>setSite({...site,showPlatforms:e.target.checked})}/>
            Show Platform Strip on Homepage
          </label>
        </div>
        <label>Supported Platforms (one per line)
          <textarea rows={3} disabled={!permissions.settings} value={(site.platforms??[]).join('\n')}
            onChange={e=>setSite({...site,platforms:e.target.value.split('\n').map(s=>s.trim()).filter(Boolean)})}/>
        </label>
      </div>

      <div className="cc-subpanel">
        <div className="cc-subpanel-head">
          <strong>Custom Homepage Slideshow Slides ({(site.heroSlides??[]).length})</strong>
          {permissions.settings&&<button type="button" className="button secondary small" onClick={()=>setSite({...site,heroSlides:[...(site.heroSlides??[]),{src:'/warehouse.jpg',alt:'ZYNTEK Fulfillment Center',caption:''}]})}>
            <Plus size={13}/> Add slide
          </button>}
        </div>
        {(site.heroSlides??[]).length===0?<p className="muted">Using default curated 3D &amp; photography hero slideshow. Add slides here to prepend custom visuals.</p>:
          <div className="cc-variant-list">
            {(site.heroSlides??[]).map((s:AnyRow,idx:number)=><div key={idx} className="cc-variant-row">
              <label>Image Path / HTTPS URL<input disabled={!permissions.settings} value={s.src} onChange={e=>setSite({...site,heroSlides:site.heroSlides.map((x:AnyRow,i:number)=>i===idx?{...x,src:e.target.value}:x)})}/></label>
              <label>Alt Text<input disabled={!permissions.settings} value={s.alt} onChange={e=>setSite({...site,heroSlides:site.heroSlides.map((x:AnyRow,i:number)=>i===idx?{...x,alt:e.target.value}:x)})}/></label>
              <label>Caption<input disabled={!permissions.settings} value={s.caption??''} onChange={e=>setSite({...site,heroSlides:site.heroSlides.map((x:AnyRow,i:number)=>i===idx?{...x,caption:e.target.value}:x)})}/></label>
              {permissions.settings&&<button type="button" className="button secondary small" aria-label="Remove slide"
                onClick={()=>setSite({...site,heroSlides:site.heroSlides.filter((_:unknown,i:number)=>i!==idx)})}><Trash2 size={14}/></button>}
            </div>)}
          </div>}
      </div>
    </div>}

    {subTab==='categories'&&<div className="panel cc-card form">
      <div className="cc-card-head">
        <div>
          <h3>Featured Service Categories (Homepage &amp; Navigation)</h3>
          <small>Updates the 3 featured category cards on the homepage and the Services dropdown immediately.</small>
        </div>
        <a className="button secondary small" href="/#services" target="_blank" rel="noopener noreferrer">View Live <ArrowUpRight size={14}/></a>
      </div>
      <div className="cc-variant-list">
        {categories.map((cat,idx)=><div key={cat.key} className="ops-card cc-card-form">
          <div className="split">
            <label>Category Title<input disabled={!permissions.category} value={cat.title}
              onChange={e=>setCategories(list=>list.map((c,i)=>i===idx?{...c,title:e.target.value}:c))}/></label>
            <label>Route Slug<input disabled value={'/'+cat.key}/></label>
          </div>
          <label>Description<textarea rows={2} disabled={!permissions.category} value={cat.description}
            onChange={e=>setCategories(list=>list.map((c,i)=>i===idx?{...c,description:e.target.value}:c))}/></label>
          <div className="actions">
            <a className="button secondary small" href={'/'+cat.key} target="_blank" rel="noopener noreferrer">View Live <ArrowUpRight size={13}/></a>
            {permissions.category&&<button type="button" className="button small" disabled={job.busy} onClick={()=>void saveCategory(cat)}>
              <Save size={13}/> Save Category
            </button>}
          </div>
        </div>)}
      </div>
    </div>}

    {subTab==='blocks'&&<div className="panel cc-card form">
      <div className="cc-card-head">
        <div>
          <h3>Homepage Authority Stats, Growth Steps &amp; Trust Pillars</h3>
          <small>Directly controls the KPI strip, 3-step growth framework, and 6 operational pillars on the homepage.</small>
        </div>
        <div className="actions">
          <a className="button secondary small" href="/" target="_blank" rel="noopener noreferrer">View Live <ArrowUpRight size={14}/></a>
          {permissions.settings&&<button type="button" className="button small" disabled={job.busy} onClick={()=>void saveHomepageBlocks()}>
            <Save size={14}/> {job.busy?'Saving…':'Publish Blocks'}
          </button>}
        </div>
      </div>

      <h4 className="cc-subhead">Authority KPI Strip ({authorityStats.length})</h4>
      <div className="cc-inline-rows">
        {authorityStats.map((stat,idx)=><div key={idx} className="split" style={{alignItems:'end'}}>
          <label>Metric Value<input type="number" step="0.1" disabled={!permissions.settings} className="tabular-nums" value={stat.value}
            onChange={e=>setAuthorityStats(list=>list.map((s,i)=>i===idx?{...s,value:Number(e.target.value)||0}:s))}/></label>
          <label>Suffix<input disabled={!permissions.settings} value={stat.suffix}
            onChange={e=>setAuthorityStats(list=>list.map((s,i)=>i===idx?{...s,suffix:e.target.value}:s))}/></label>
          <label>Label<input disabled={!permissions.settings} value={stat.label}
            onChange={e=>setAuthorityStats(list=>list.map((s,i)=>i===idx?{...s,label:e.target.value}:s))}/></label>
        </div>)}
      </div>

      <h4 className="cc-subhead">Six Operational Trust Pillars ({trustPillars.length})</h4>
      <div className="cc-inline-rows">
        {trustPillars.map((pillar,idx)=><div key={pillar.code+idx} className="split" style={{alignItems:'start'}}>
          <label>Title ({pillar.code})<input disabled={!permissions.settings} value={pillar.title}
            onChange={e=>setTrustPillars(list=>list.map((p,i)=>i===idx?{...p,title:e.target.value}:p))}/></label>
          <label>Detail<textarea rows={2} disabled={!permissions.settings} value={pillar.detail}
            onChange={e=>setTrustPillars(list=>list.map((p,i)=>i===idx?{...p,detail:e.target.value}:p))}/></label>
        </div>)}
      </div>
    </div>}

    {subTab==='coupons'&&<div className="panel cc-card">
      <div className="cc-toolbar">
        <label className="cc-search-box"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search promo code…"/></label>
        {permissions.coupon&&<button type="button" className="button small" onClick={()=>openEditor('coupon')}><Plus size={14}/> Create coupon</button>}
      </div>
      <div className="table-wrap"><table className="cc-table">
        <thead><tr><th>Code</th><th>Discount</th><th>Min Order</th><th>Applies To</th><th>Usage Limit</th><th>Expires</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          {coupons.filter(c=>!q||c.key.toLowerCase().includes(q)).map(c=><tr key={c.key}>
            <td><strong><Tag size={12}/> {c.key}</strong></td>
            <td>{c.type==='percent'?`${c.value}%`:rupees(Number(c.value??0))}</td>
            <td>{rupees(Number(c.minimum??0))}</td>
            <td>{c.applies??'all'}</td>
            <td>{c.usageLimit?`${c.usedCount??0} / ${c.usageLimit}`:'Unlimited'}</td>
            <td>{c.expires||'No expiry'}</td>
            <td>
              <button type="button" disabled={!permissions.coupon} className={'status '+(c.published?'positive':'')}
                onClick={()=>void toggleQuickPublish('coupon',c)}>{c.published?'Active':'Draft'}</button>
            </td>
            <td><button type="button" className="button secondary small" onClick={()=>openEditor('coupon',c)}><SlidersHorizontal size={13}/> Edit</button></td>
          </tr>)}
          {!coupons.length&&<tr><td colSpan={8} className="cc-empty-cell">No coupons created yet.</td></tr>}
        </tbody>
      </table></div>
    </div>}

    {subTab==='faqs'&&<div className="panel cc-card">
      <div className="cc-toolbar">
        <label className="cc-search-box"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search FAQ questions…"/></label>
        <a className="button secondary small" href="/faq" target="_blank" rel="noopener noreferrer">View Live FAQs <ArrowUpRight size={14}/></a>
        {permissions.faq&&<button type="button" className="button small" onClick={()=>openEditor('faq')}><Plus size={14}/> Add FAQ</button>}
      </div>
      <div className="table-wrap"><table className="cc-table">
        <thead><tr><th>Question</th><th>Sort</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          {faqs.filter(f=>!q||[f.title,f.answer].join(' ').toLowerCase().includes(q)).map(f=><tr key={f.key}>
            <td><strong>{f.title}</strong><small className="cc-slug">{String(f.answer??'').slice(0,90)}…</small></td>
            <td>{f.sort??0}</td>
            <td>
              <button type="button" disabled={!permissions.faq} className={'status '+(f.published!==false?'positive':'')}
                onClick={()=>void toggleQuickPublish('faq',f)}>{f.published!==false?'Published':'Draft'}</button>
            </td>
            <td><button type="button" className="button secondary small" onClick={()=>openEditor('faq',f)}><SlidersHorizontal size={13}/> Edit</button></td>
          </tr>)}
        </tbody>
      </table></div>
    </div>}

    {subTab==='testimonials'&&<div className="panel cc-card">
      <div className="cc-toolbar">
        <label className="cc-search-box"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search testimonials or companies…"/></label>
        {permissions.testimonial&&<button type="button" className="button small" onClick={()=>openEditor('testimonial')}><Plus size={14}/> Add testimonial</button>}
      </div>
      <div className="table-wrap"><table className="cc-table">
        <thead><tr><th>Client &amp; Company</th><th>Rating</th><th>Quote</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          {testimonials.filter(t=>!q||[t.title,t.company,t.quote].join(' ').toLowerCase().includes(q)).map(t=><tr key={t.key}>
            <td><strong>{t.title}</strong><small className="cc-slug">{t.company}{t.industry?' · '+t.industry:''}</small></td>
            <td>{'★'.repeat(Number(t.rating??5))}</td>
            <td><small>{String(t.quote??'').slice(0,85)}…</small></td>
            <td>
              <button type="button" disabled={!permissions.testimonial} className={'status '+(t.published?'positive':'')}
                onClick={()=>void toggleQuickPublish('testimonial',t)}>{t.published?'Published':'Draft'}</button>
            </td>
            <td><button type="button" className="button secondary small" onClick={()=>openEditor('testimonial',t)}><SlidersHorizontal size={13}/> Edit</button></td>
          </tr>)}
          {!testimonials.length&&<tr><td colSpan={5} className="cc-empty-cell">No testimonials added yet.</td></tr>}
        </tbody>
      </table></div>
    </div>}

    {subTab==='contact-legal'&&<div className="cc-two-col">
      <div className="panel cc-card form">
        <div className="cc-card-head">
          <div>
            <h3>Company Contact, Identity &amp; Footer Links</h3>
            <small>Updates header brand, contact page, WhatsApp, GSTIN, and footer navigation.</small>
          </div>
          {permissions.settings&&<button type="button" className="button small" disabled={job.busy} onClick={()=>void saveWebsiteSettings()}>
            <Save size={14}/> Save contact
          </button>}
        </div>
        <div className="split">
          <label>Brand Name *<input disabled={!permissions.settings} value={site.brand} onChange={e=>setSite({...site,brand:e.target.value})}/></label>
          <label>Support Phone<input disabled={!permissions.settings} value={site.phone} onChange={e=>setSite({...site,phone:e.target.value})}/></label>
          <label>Support Email<input type="email" disabled={!permissions.settings} value={site.email} onChange={e=>setSite({...site,email:e.target.value})}/></label>
          <label>WhatsApp Digits<input disabled={!permissions.settings} value={site.whatsapp} onChange={e=>setSite({...site,whatsapp:e.target.value})}/></label>
          <label>Business Address<input disabled={!permissions.settings} value={site.address} onChange={e=>setSite({...site,address:e.target.value})}/></label>
          <label>GSTIN<input disabled={!permissions.settings} value={site.gst} onChange={e=>setSite({...site,gst:e.target.value})}/></label>
        </div>
        <label>Footer About Summary<textarea rows={2} disabled={!permissions.settings} value={site.about} onChange={e=>setSite({...site,about:e.target.value})}/></label>

        <div className="cc-subpanel">
          <div className="cc-subpanel-head">
            <strong>Custom Footer Links</strong>
            {permissions.settings&&<button type="button" className="button secondary small" onClick={()=>setSite({...site,footerLinks:[...(site.footerLinks??[]),{label:'Link label',url:'/about'}]})}><Plus size={13}/> Add link</button>}
          </div>
          {(site.footerLinks??[]).map((l:AnyRow,idx:number)=><div key={idx} className="cc-addon-row">
            <label>Label<input disabled={!permissions.settings} value={l.label} onChange={e=>setSite({...site,footerLinks:site.footerLinks.map((x:AnyRow,i:number)=>i===idx?{...x,label:e.target.value}:x)})}/></label>
            <label>Path / URL<input disabled={!permissions.settings} value={l.url} onChange={e=>setSite({...site,footerLinks:site.footerLinks.map((x:AnyRow,i:number)=>i===idx?{...x,url:e.target.value}:x)})}/></label>
            {permissions.settings&&<button type="button" className="button secondary small" onClick={()=>setSite({...site,footerLinks:site.footerLinks.filter((_:unknown,i:number)=>i!==idx)})}><Trash2 size={14}/></button>}
          </div>)}
        </div>
      </div>

      <div className="panel cc-card">
        <div className="cc-card-head">
          <div>
            <h3>Legal Policies</h3>
            <small>Edit Privacy Policy, Terms, Refund, Shipping, and Cookie policies.</small>
          </div>
        </div>
        <div className="table-wrap"><table className="cc-table">
          <thead><tr><th>Policy Page</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {['privacy-policy','terms','refund-policy','shipping-policy','cookie-policy'].map(slug=>{
              const found=legalRows.find(r=>r.key===slug)??{key:slug,title:slug.replaceAll('-',' '),body:'',published:true};
              return <tr key={slug}>
                <td><strong>{found.title}</strong><small className="cc-slug">/{slug}</small></td>
                <td><span className={'status '+(found.published?'positive':'')}>{found.published?'Published':'Draft'}</span></td>
                <td>
                  <div className="cc-row-actions">
                    <button type="button" className="button secondary small" onClick={()=>openEditor('legal',found)}>Edit</button>
                    <a className="cc-live-icon" href={'/'+slug} target="_blank" rel="noopener noreferrer" aria-label={`View ${slug}`}><ArrowUpRight size={15}/></a>
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table></div>
      </div>
    </div>}

    <AdminDrawer
      open={drawerKind!==null&&drawerForm!==null}
      title={drawerKind?`${drawerMode==='new'?'Create':'Edit'} ${drawerKind}`:''}
      liveHref={drawerKind==='faq'?'/faq':drawerKind==='legal'&&drawerForm?.key?'/'+drawerForm.key:undefined}
      isDirty={drawerDirty}
      readOnly={drawerKind? !permissions[drawerKind]:false}
      onClose={()=>setDrawerKind(null)}
      footer={<div className="cc-drawer-foot-row">
        {drawerMode==='edit'&&drawerKind&&drawerKind!=='legal'&&drawerForm?.key&&permissions[drawerKind]&&
          <button type="button" className="button secondary small" onClick={()=>void archiveRecord(drawerKind,drawerForm.key)}><Archive size={14}/> Archive</button>}
        <div className="actions">
          <button type="button" className="button secondary small" onClick={()=>{if(!drawerDirty||window.confirm('Discard unsaved changes?'))setDrawerKind(null);}}>Cancel</button>
          {drawerKind&&permissions[drawerKind]&&<button type="button" className="button small" disabled={job.busy} onClick={()=>void saveDrawerRecord()}>
            <Save size={14}/> Save
          </button>}
        </div>
      </div>}>
      {drawerForm&&drawerKind==='coupon'&&<div className="form cc-drawer-form">
        <label>Promo Code *<input disabled={drawerMode==='edit'||!permissions.coupon} value={drawerForm.key} placeholder="WELCOME10"
          onChange={e=>setDrawerForm({...drawerForm,key:e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g,'')})}/></label>
        <div className="split">
          <label>Discount Type<select disabled={!permissions.coupon} value={drawerForm.type} onChange={e=>setDrawerForm({...drawerForm,type:e.target.value})}>
            <option value="percent">Percentage (%)</option><option value="fixed">Flat Amount (₹)</option>
          </select></label>
          <label>Discount Value<input type="number" min="0" step="0.01" disabled={!permissions.coupon} value={drawerForm.value} onChange={e=>setDrawerForm({...drawerForm,value:Number(e.target.value)})}/></label>
          <label>Minimum Order (₹)<input type="number" min="0" step="1" disabled={!permissions.coupon} value={drawerForm.minimum??0} onChange={e=>setDrawerForm({...drawerForm,minimum:Number(e.target.value)})}/></label>
          <label>Applies To<select disabled={!permissions.coupon} value={drawerForm.applies??'all'} onChange={e=>setDrawerForm({...drawerForm,applies:e.target.value})}>
            <option value="all">All Checkout</option><option value="booking">Warehouse Bookings</option><option value="order">Product Orders</option>
          </select></label>
          <label>Expiry Date<input type="date" disabled={!permissions.coupon} value={drawerForm.expires??''} onChange={e=>setDrawerForm({...drawerForm,expires:e.target.value})}/></label>
          <label>Usage Limit (0 = unlimited)<input type="number" min="0" disabled={!permissions.coupon} value={drawerForm.usageLimit??0} onChange={e=>setDrawerForm({...drawerForm,usageLimit:Number(e.target.value)})}/></label>
        </div>
        <label className="inline-label"><input type="checkbox" disabled={!permissions.coupon} checked={Boolean(drawerForm.published)} onChange={e=>setDrawerForm({...drawerForm,published:e.target.checked})}/> Active / Published</label>
      </div>}

      {drawerForm&&drawerKind==='faq'&&<div className="form cc-drawer-form">
        <label>Question *<input disabled={!permissions.faq} value={drawerForm.title} onChange={e=>setDrawerForm({...drawerForm,title:e.target.value})}/></label>
        <label>Answer *<textarea rows={5} disabled={!permissions.faq} value={drawerForm.answer} onChange={e=>setDrawerForm({...drawerForm,answer:e.target.value})}/></label>
        <div className="split">
          <label>Sort Order<input type="number" min="0" disabled={!permissions.faq} value={drawerForm.sort??0} onChange={e=>setDrawerForm({...drawerForm,sort:Number(e.target.value)})}/></label>
          <label className="inline-label"><input type="checkbox" disabled={!permissions.faq} checked={drawerForm.published!==false} onChange={e=>setDrawerForm({...drawerForm,published:e.target.checked})}/> Published</label>
        </div>
      </div>}

      {drawerForm&&drawerKind==='testimonial'&&<div className="form cc-drawer-form">
        <div className="split">
          <label>Client Name *<input disabled={!permissions.testimonial} value={drawerForm.title} onChange={e=>setDrawerForm({...drawerForm,title:e.target.value})}/></label>
          <label>Company *<input disabled={!permissions.testimonial} value={drawerForm.company} onChange={e=>setDrawerForm({...drawerForm,company:e.target.value})}/></label>
          <label>Industry<input disabled={!permissions.testimonial} value={drawerForm.industry??''} onChange={e=>setDrawerForm({...drawerForm,industry:e.target.value})}/></label>
          <label>Rating (1–5)<input type="number" min="1" max="5" disabled={!permissions.testimonial} value={drawerForm.rating??5} onChange={e=>setDrawerForm({...drawerForm,rating:Number(e.target.value)})}/></label>
        </div>
        <label>Quote *<textarea rows={4} disabled={!permissions.testimonial} value={drawerForm.quote} onChange={e=>setDrawerForm({...drawerForm,quote:e.target.value})}/></label>
        <label>Portrait Image URL<input disabled={!permissions.testimonial} value={drawerForm.image??''} onChange={e=>setDrawerForm({...drawerForm,image:e.target.value})}/></label>
        <label className="inline-label"><input type="checkbox" disabled={!permissions.testimonial} checked={Boolean(drawerForm.published)} onChange={e=>setDrawerForm({...drawerForm,published:e.target.checked})}/> Published on storefront</label>
      </div>}

      {drawerForm&&drawerKind==='legal'&&<div className="form cc-drawer-form">
        <label>Policy Title *<input disabled={!permissions.legal} value={drawerForm.title} onChange={e=>setDrawerForm({...drawerForm,title:e.target.value})}/></label>
        <label>Policy Content *<textarea rows={10} disabled={!permissions.legal} value={drawerForm.body} onChange={e=>setDrawerForm({...drawerForm,body:e.target.value})}/></label>
        <label className="inline-label"><input type="checkbox" disabled={!permissions.legal} checked={Boolean(drawerForm.published)} onChange={e=>setDrawerForm({...drawerForm,published:e.target.checked})}/> Published</label>
      </div>}
    </AdminDrawer>
  </section>;
}

export function AuditTrailPanel({audits}:{audits:AuditRow[]}) {
  const [search,setSearch]=useState('');
  const [targetFilter,setTargetFilter]=useState('');
  const targets=[...new Set(audits.map(a=>a.target))];
  const filtered=useMemo(()=>{
    const q=search.trim().toLowerCase();
    return audits.filter(a=>{
      const matchesQ=!q||[a.actor,a.action,a.target,a.reference,a.summary].join(' ').toLowerCase().includes(q);
      const matchesT=!targetFilter||a.target===targetFilter;
      return matchesQ&&matchesT;
    });
  },[audits,search,targetFilter]);

  const fmt=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});

  return <section className="panel cc-card">
    <div className="cc-toolbar">
      <label className="cc-search-box"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Filter audit log by actor, record or summary…"/></label>
      <label>
        <span>Target</span>
        <select value={targetFilter} onChange={e=>setTargetFilter(e.target.value)}>
          <option value="">All targets</option>
          {targets.map(t=><option key={t} value={t}>{t}</option>)}
        </select>
      </label>
    </div>

    <div className="table-wrap"><table className="cc-table">
      <thead><tr><th>When (IST)</th><th>Actor</th><th>Action</th><th>Target &amp; Ref</th><th>Before / After Summary</th></tr></thead>
      <tbody>
        {filtered.map(a=><tr key={a.key}>
          <td><span className="cc-meta-text">{a.createdAt?fmt.format(new Date(a.createdAt)):'—'}</span></td>
          <td><strong>{a.actor}</strong></td>
          <td><span className="status">{a.action}</span></td>
          <td><strong>{a.target}</strong><small className="cc-slug">{a.reference}</small></td>
          <td>
            <div className="cc-audit-summary">
              <span><History size={12}/> {a.summary}</span>
            </div>
          </td>
        </tr>)}
        {!filtered.length&&<tr><td colSpan={5} className="cc-empty-cell">No matching audit entries recorded yet.</td></tr>}
      </tbody>
    </table></div>
  </section>;
}
