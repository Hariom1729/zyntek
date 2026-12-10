'use client';

import {useId,useMemo,useState} from 'react';
import {AnimatePresence,motion} from 'framer-motion';
import {ArrowRight,ChevronDown,MessageCircle,Search,Sparkles,X} from 'lucide-react';
import {
  dispatchAskZeni,
  FAQ_TOPICS,
  filterSmartFaqs,
  normalizeSmartFaqs,
  type FaqTopic,
} from '@/lib/storefront-tools';
import {AnimatedCard,AnimatedCardGrid} from './animated-card';
import {useSafeReducedMotion} from './motion-primitives';

type RawFaq={key?:string;title:string;answer:string};

export function SmartFaq({rows}:{rows:RawFaq[]}) {
  const [query,setQuery]=useState('');
  const [topic,setTopic]=useState<FaqTopic>('All');
  const [openKey,setOpenKey]=useState<string|null>(null);
  const reduce=useSafeReducedMotion();
  const searchId=useId();

  const normalized=useMemo(()=>normalizeSmartFaqs(rows),[rows]);
  const filtered=useMemo(()=>filterSmartFaqs(normalized,query,topic),[normalized,query,topic]);

  const showZeniCallout=query.trim().length>0||filtered.length<=2;
  const zeniPrompt=query.trim()
    ?query.trim()
    :`Tell me more about ${topic==='All'?'ZYNTEK warehouse booking, pricing and seller services':topic}`;

  return <section className="sf-faq-smart" aria-label="Searchable FAQ explorer">
    <div className="sf-faq-toolbar">
      <div className="sf-faq-search-box">
        <Search size={17} aria-hidden="true"/>
        <label htmlFor={searchId} className="sr-only">Search frequently asked questions</label>
        <input
          id={searchId}
          type="search"
          value={query}
          onChange={e=>setQuery(e.target.value)}
          placeholder="Search GST, warehouse pricing, refunds, Amazon FBA, holds…"
        />
        {query&&(
          <button type="button" className="sf-faq-clear" aria-label="Clear search" onClick={()=>setQuery('')}>
            <X size={14}/>
          </button>
        )}
      </div>

      <div className="sf-faq-meta tabular-nums" role="status">
        Showing <strong>{filtered.length}</strong> of {normalized.length} questions
      </div>
    </div>

    <div className="sf-faq-topics" role="tablist" aria-label="Filter FAQ by topic">
      {FAQ_TOPICS.map(item=>{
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
            <motion.span layoutId="faq-topic-pill" className="sf-impact-tab-pill" transition={{type:'spring',stiffness:420,damping:32}}/>
          )}
          <span className="sf-impact-tab-label">{item}</span>
        </button>;
      })}
    </div>

    {filtered.length>0?(
      <AnimatedCardGrid key={topic} className="sf-faq-accordion-list" disableParallax>
        {filtered.map(item=>{
          const isOpen=openKey===item.key;
          return <AnimatedCard as="div" interactive={false} disableParallax key={item.key} className={'sf-faq-item'+(isOpen?' is-open':'')}>
            <button
              type="button"
              className="sf-faq-trigger"
              aria-expanded={isOpen}
              onClick={()=>setOpenKey(isOpen?null:item.key)}
            >
              <div className="sf-faq-trigger-copy">
                <span className="sf-tag-pill">{item.topic}</span>
                <strong>{item.title}</strong>
              </div>
              <ChevronDown size={18} className="sf-faq-chevron" aria-hidden="true"/>
            </button>
            <AnimatePresence initial={false}>
              {isOpen&&(
                <motion.div
                  initial={reduce?false:{height:0,opacity:0}}
                  animate={{height:'auto',opacity:1}}
                  exit={reduce?undefined:{height:0,opacity:0}}
                  transition={{duration:0.18}}
                  style={{overflow:'hidden'}}
                >
                  <p className="sf-faq-answer">{item.answer}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </AnimatedCard>;
        })}
      </AnimatedCardGrid>
    ):(
      <AnimatedCard as="div" interactive={false} disableParallax className="panel sf-faq-empty">
        <p>No FAQ entries directly matched &ldquo;{query}&rdquo; under <strong>{topic}</strong>.</p>
      </AnimatedCard>
    )}

    {showZeniCallout&&(
      <AnimatedCard as="aside" disableParallax className="sf-zeni-handoff" aria-label="Ask Zeni assistant">
        <div className="sf-zeni-handoff-copy">
          <span className="kicker"><Sparkles size={12} aria-hidden="true"/> Instant AI Concierge</span>
          <strong>
            {query.trim()
              ?`Still have a question about “${query.trim()}”?`
              :'Need help comparing storage slots or seller onboarding?'}
          </strong>
          <p className="muted">Ask Zeni directly — she checks live warehouse availability, published pricing, and GST rules.</p>
        </div>
        <button
          type="button"
          className="button"
          onClick={()=>dispatchAskZeni(zeniPrompt)}
        >
          <MessageCircle size={16} aria-hidden="true"/>
          Ask Zeni this question <ArrowRight size={15}/>
        </button>
      </AnimatedCard>
    )}
  </section>;
}
