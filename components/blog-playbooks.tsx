'use client';

import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {motion} from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckSquare,
  Clock3,
  Download,
  Loader2,
  Search,
  Square,
} from 'lucide-react';
import {
  PLAYBOOK_TOPICS,
  playbookTotalWords,
  type PlaybookTopic,
  type SellerPlaybook,
} from '@/lib/playbooks-data';
import {CurtainImage,SpotlightCard,SpotlightCardGroup,useSafeReducedMotion} from './motion-primitives';
import {pushToast} from './toast-provider';

export function BlogPlaybookIndex({playbooks}:{playbooks:SellerPlaybook[]}) {
  const [topic,setTopic]=useState<PlaybookTopic>('All');
  const [query,setQuery]=useState('');
  const reduce=useSafeReducedMotion();

  const filtered=useMemo(()=>{
    const q=query.trim().toLowerCase();
    return playbooks.filter(pb=>{
      if(topic!=='All'&&pb.topic!==topic)return false;
      if(!q)return true;
      return `${pb.title} ${pb.description} ${pb.topic}`.toLowerCase().includes(q);
    });
  },[playbooks,topic,query]);

  return <section className="shell section sf-playbooks-index">
    <div className="sf-playbook-toolbar">
      <div className="sf-impact-tabs" role="tablist" aria-label="Filter playbooks by topic">
        {PLAYBOOK_TOPICS.map(item=>{
          const active=topic===item;
          return <button
            key={item}
            type="button"
            role="tab"
            aria-selected={active}
            className={'sf-impact-tab'+(active?' is-active':'')}
            onClick={()=>setTopic(item)}
          >
            {active&&!reduce&&(
              <motion.span
                layoutId="playbook-topic-pill"
                className="sf-impact-tab-pill"
                transition={{type:'spring',stiffness:400,damping:32}}
              />
            )}
            <span className="sf-impact-tab-label">{item}</span>
          </button>;
        })}
      </div>

      <label className="sf-faq-search-box" aria-label="Search seller playbooks">
        <Search size={16} aria-hidden="true"/>
        <input
          type="search"
          value={query}
          onChange={e=>setQuery(e.target.value)}
          placeholder="Search checklists, FBA, GST, festive…"
        />
      </label>
    </div>

    {filtered.length===0?(
      <div className="panel sf-playbook-empty">
        <p className="muted">No playbooks match &ldquo;{query}&rdquo;. Clear filters to see all seller guides.</p>
      </div>
    ):(
      <SpotlightCardGroup key={`${topic}-${query}`} className="service-grid">
        {filtered.map(pb=>{
          const readMins=Math.max(1,Math.ceil(playbookTotalWords(pb)/180));
          return <SpotlightCard key={pb.slug} className="service-card image-card resource-card sf-playbook-card">
            <Link href={'/blog/'+pb.slug} className="resource-photo" aria-label={pb.title}>
              <CurtainImage aspectRatio="16 / 10" immediate>
                <img src={pb.imageSrc} alt={pb.imageAlt} loading="lazy" decoding="async"/>
              </CurtainImage>
            </Link>
            <div className="image-card-body">
              <div className="sf-playbook-meta-row">
                <small className="card-meta-inline">{pb.topic}</small>
                <small className="tabular-nums"><Clock3 size={12}/> {readMins} min · {pb.checklist.length} steps</small>
              </div>
              <h3><Link href={'/blog/'+pb.slug}>{pb.title}</Link></h3>
              <p className="service-card-desc">{pb.description}</p>
              <div className="card-actions">
                <Link className="text-link animated-link cta-learn-more" href={'/blog/'+pb.slug}>
                  <span>Open Playbook &amp; Checklist</span> <ArrowRight size={16}/>
                </Link>
              </div>
            </div>
          </SpotlightCard>;
        })}
      </SpotlightCardGroup>
    )}
  </section>;
}

export function BlogPlaybookArticle({playbook}:{playbook:SellerPlaybook}) {
  const storageKey=`zyntekPlaybookChecklist:${playbook.slug}`;
  const [checkedIds,setCheckedIds]=useState<string[]>([]);
  const [progressPct,setProgressPct]=useState(0);
  const [downloading,setDownloading]=useState(false);

  useEffect(()=>{
    try {
      const saved=JSON.parse(localStorage.getItem(storageKey)??'[]');
      if(Array.isArray(saved))setCheckedIds(saved.map(String));
    } catch { /* ignore storage errors */ }
  },[storageKey]);

  useEffect(()=>{
    const onScroll=()=>{
      const docHeight=document.documentElement.scrollHeight-window.innerHeight;
      if(docHeight<=0){setProgressPct(0);return;}
      const pct=Math.max(0,Math.min(100,Math.round((window.scrollY/docHeight)*100)));
      setProgressPct(pct);
    };
    onScroll();
    window.addEventListener('scroll',onScroll,{passive:true});
    return ()=>window.removeEventListener('scroll',onScroll);
  },[]);

  function toggleItem(id:string) {
    setCheckedIds(prev=>{
      const next=prev.includes(id)?prev.filter(x=>x!==id):[...prev,id];
      try {localStorage.setItem(storageKey,JSON.stringify(next));} catch { /* ignore */ }
      return next;
    });
  }

  const readMins=useMemo(()=>Math.max(1,Math.ceil(playbookTotalWords(playbook)/180)),[playbook]);
  const completedCount=playbook.checklist.filter(item=>checkedIds.includes(item.id)).length;
  const checklistPct=playbook.checklist.length
    ?Math.round((completedCount/playbook.checklist.length)*100)
    :0;

  async function downloadChecklistPdf() {
    setDownloading(true);
    try {
      const res=await fetch('/api/public/checklist-pdf',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          playbookSlug:playbook.slug,
          checkedIds,
          title:playbook.title,
          topic:playbook.topic,
          checklistTitle:playbook.checklistTitle,
          items:playbook.checklist.map(item=>({
            label:item.label,
            detail:item.detail,
            checked:checkedIds.includes(item.id),
          })),
        }),
      });
      if(!res.ok)throw new Error('Failed to build printable PDF checklist.');
      const blob=await res.blob();
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');
      a.href=url;
      a.download=`${playbook.slug}-checklist.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      pushToast({title:'Checklist PDF ready',description:`Saved ${completedCount}/${playbook.checklist.length} checked items.`});
    } catch(err) {
      pushToast({title:'Download failed',description:(err as Error).message});
    } finally {
      setDownloading(false);
    }
  }

  return <>
    <div className="sf-read-progress-track" aria-hidden="true">
      <div className="sf-read-progress-fill" style={{width:`${progressPct}%`}}/>
    </div>

    <div className="shell detail-cover">
      <img src={playbook.imageSrc} alt={playbook.imageAlt} style={{width:'100%',maxHeight:420,objectFit:'cover',borderRadius:16}}/>
    </div>

    <div className="shell section sf-playbook-article-layout">
      <aside className="sf-playbook-toc">
        <div className="panel sf-playbook-toc-card">
          <Link href="/blog" className="text-link" style={{marginBottom:12,display:'inline-flex',alignItems:'center',gap:6}}>
            <ArrowLeft size={14}/> Back to Playbooks
          </Link>
          <strong className="card-meta-inline" style={{display:'inline-flex',alignItems:'center',gap:6}}><BookOpen size={13}/> Table of Contents</strong>
          <div className="sf-playbook-toc-meta tabular-nums">
            <span>{readMins} min read</span>
            <span>Updated {playbook.updatedDate}</span>
          </div>
          <nav aria-label="Article sections">
            {playbook.sections.map(sec=>(
              <a key={sec.id} href={'#'+sec.id}>{sec.heading}</a>
            ))}
            <a href="#interactive-checklist">{playbook.checklistTitle}</a>
          </nav>
        </div>
      </aside>

      <article className="prose sf-playbook-body">
        {playbook.sections.map(sec=>(
          <section key={sec.id} id={sec.id} className="sf-playbook-sec">
            <h2>{sec.heading}</h2>
            <p>{sec.body}</p>
            {sec.bullets&&sec.bullets.length>0&&(
              <ul>
                {sec.bullets.map(b=><li key={b}>{b}</li>)}
              </ul>
            )}
          </section>
        ))}

        <section id="interactive-checklist" className="panel sf-checklist-panel">
          <div className="sf-checklist-head">
            <div>
              <h2>{playbook.checklistTitle}</h2>
            </div>
            <span className="sf-checklist-count tabular-nums">{completedCount} of {playbook.checklist.length} completed ({checklistPct}%)</span>
          </div>

          <div className="sf-checklist-bar" aria-hidden="true">
            <div className="sf-checklist-bar-fill" style={{width:`${checklistPct}%`}}/>
          </div>

          <ul className="sf-checklist-items">
            {playbook.checklist.map(item=>{
              const checked=checkedIds.includes(item.id);
              return <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={checked}
                  className={'sf-checklist-btn'+(checked?' is-checked':'')}
                  onClick={()=>toggleItem(item.id)}
                >
                  <span className="sf-checklist-icon">
                    {checked?<CheckSquare size={18}/>:<Square size={18}/>}
                  </span>
                  <span className="sf-checklist-text">
                    <strong>{item.label}</strong>
                    <small>{item.detail}</small>
                  </span>
                </button>
              </li>;
            })}
          </ul>

          <div className="actions">
            <button type="button" className="button" disabled={downloading} onClick={downloadChecklistPdf}>
              {downloading?<><Loader2 size={16} className="spin"/> Preparing PDF…</>:<><Download size={16}/> Download Branded PDF Checklist</>}
            </button>
          </div>
        </section>
      </article>
    </div>
  </>;
}
