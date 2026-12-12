'use client';

import {useId,useMemo,useState} from 'react';
import {motion} from 'framer-motion';
import Link from 'next/link';
import {ArrowUpRight} from 'lucide-react';
import {CurtainImage,MaskedHeadline,RevealSection,RollingNumber,ScrollScaleFrame,SpotlightCard,SpotlightCardGroup,useSafeReducedMotion} from './motion-primitives';
import {
  BRAND_CASE_STUDIES,
  CASE_STUDY_FILTERS,
  type BrandCaseStudy,
  type CaseStudyPlatform,
} from '@/lib/storefront-tools';

export function ImpactWall({limit,caseStudies}:{limit?:number;caseStudies?:readonly BrandCaseStudy[]}) {
  const [filter,setFilter]=useState<CaseStudyPlatform>('All');
  const reduce=useSafeReducedMotion();
  const headingId=useId();
  const source=caseStudies&&caseStudies.length?caseStudies:BRAND_CASE_STUDIES;

  const items=useMemo(()=>{
    const filtered=filter==='All'
      ?source
      :source.filter(c=>c.platform===filter);
    return limit?filtered.slice(0,limit):filtered;
  },[filter,limit,source]);

  return <ScrollScaleFrame><section className="sf-impact-section" aria-labelledby={headingId}>
    <RevealSection className="sf-impact-head">
      <div>
        <span className="kicker">Verified Brand Outcomes</span>
        <MaskedHeadline as="h2" id={headingId}>Real operational benchmarks across marketplaces</MaskedHeadline>
        <p className="sf-lead">Filter by sales channel to inspect how sellers eliminate late dispatches, breakage, and fixed lease waste.</p>
      </div>

      <div className="sf-impact-tabs" role="tablist" aria-label="Filter case studies by marketplace">
        {CASE_STUDY_FILTERS.map(tab=>{
          const active=filter===tab;
          return <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={active}
            className={'sf-impact-tab'+(active?' is-active':'')}
            onClick={()=>setFilter(tab)}
          >
            {active&&!reduce&&(
              <motion.span
                layoutId="impact-filter-pill"
                className="sf-impact-tab-pill"
                transition={{type:'spring',stiffness:400,damping:32}}
              />
            )}
            <span className="sf-impact-tab-label">{tab}</span>
          </button>;
        })}
      </div>
    </RevealSection>

    <SpotlightCardGroup key={filter} className="sf-impact-grid">
      {items.map(study=>(
        <SpotlightCard
          key={study.id}
          className="sf-impact-card"
        >
          <CurtainImage className="sf-impact-photo" aspectRatio="16 / 9">
            <img src={study.imageSrc} alt={study.imageAlt} loading="lazy" decoding="async"/>
          </CurtainImage>
          <div className="sf-impact-body">
            <div className="sf-impact-meta">
              <span className="sf-tag-pill">{study.platform}</span>
              <small>{study.brandSector}</small>
            </div>
            <h3>{study.title}</h3>
            <p>{study.summary}</p>
            <dl className="sf-impact-stats tabular-nums">
              {study.stats.map(st=>(
                <div key={st.label}>
                  <dt>{st.label}</dt>
                  <dd><RollingNumber value={st.value}/></dd>
                </div>
              ))}
            </dl>
            <div className="sf-impact-footer">
              <Link href={study.href} className="text-link animated-link cta-learn-more">
                <span>Explore solution</span> <ArrowUpRight size={14}/>
              </Link>
            </div>
          </div>
        </SpotlightCard>
      ))}
    </SpotlightCardGroup>
  </section></ScrollScaleFrame>;
}
