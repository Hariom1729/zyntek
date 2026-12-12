'use client';

import {useEffect,useRef,useState,type ComponentProps,type ReactNode} from 'react';
import dynamic from 'next/dynamic';
import type {BrandCaseStudy,FacilitySummary,FulfillmentBundleOverrides,SavingsModelOverrides,StorefrontHub} from '@/lib/storefront-tools';
import type {GraderCustomConfig} from '@/lib/readiness-grader';
import type {WalkthroughStepCmsItem} from '@/lib/cms-modules-shared';
import type {CrossSellProduct} from './pallet-previewer';

function SectionPlaceholder({minHeight,label}:{minHeight:number;label:string}) {
  return <div className="panel skeleton-shimmer" style={{minHeight,borderRadius:20}} aria-busy="true" role="status">
    <span className="sr-only">{label}</span>
  </div>;
}

function DeferredMount({minHeight,label,children}:{minHeight:number;label:string;children:ReactNode}) {
  const host=useRef<HTMLDivElement>(null);
  const [visible,setVisible]=useState(false);

  useEffect(()=>{
    const el=host.current;
    if(!el||visible)return;
    if(typeof IntersectionObserver==='undefined'){setVisible(true);return;}
    const observer=new IntersectionObserver(([entry])=>{
      if(entry?.isIntersecting){setVisible(true);observer.disconnect();}
    },{rootMargin:'320px'});
    observer.observe(el);
    return()=>observer.disconnect();
  },[visible]);

  return <div ref={host} style={{minHeight:visible?undefined:minHeight}}>
    {visible?children:<SectionPlaceholder minHeight={minHeight} label={label}/>}
  </div>;
}

const HubNetworkMapDynamic=dynamic(
  ()=>import('./hub-network-map').then(m=>m.HubNetworkMap),
  {ssr:false,loading:()=><SectionPlaceholder minHeight={460} label="Loading logistics network map…"/>},
);

const SavingsCalculatorDynamic=dynamic(
  ()=>import('./savings-calculator').then(m=>m.SavingsCalculator),
  {ssr:false,loading:()=><SectionPlaceholder minHeight={420} label="Loading ROI calculator…"/>},
);

const FulfillmentConfiguratorDynamic=dynamic(
  ()=>import('./fulfillment-configurator').then(m=>m.FulfillmentConfigurator),
  {ssr:false,loading:()=><SectionPlaceholder minHeight={440} label="Loading fulfillment bundle configurator…"/>},
);

const MarketplaceGraderDynamic=dynamic(
  ()=>import('./marketplace-grader').then(m=>m.MarketplaceGrader),
  {ssr:false,loading:()=><SectionPlaceholder minHeight={420} label="Loading readiness grader…"/>},
);

const PalletPreviewerDynamic=dynamic(
  ()=>import('./pallet-previewer').then(m=>m.PalletPreviewer),
  {ssr:false,loading:()=><SectionPlaceholder minHeight={480} label="Loading 3D pallet previewer…"/>},
);

const FacilityTourDynamic=dynamic(
  ()=>import('./facility-tour').then(m=>m.FacilityTour),
  {ssr:false,loading:()=><SectionPlaceholder minHeight={460} label="Loading guided facility tour…"/>},
);

const FulfillmentWalkthroughDynamic=dynamic(
  ()=>import('./fulfillment-walkthrough').then(m=>m.FulfillmentWalkthrough),
  {ssr:false,loading:()=><SectionPlaceholder minHeight={420} label="Loading fulfillment walkthrough…"/>},
);

const ImpactWallDynamic=dynamic(
  ()=>import('./impact-wall').then(m=>m.ImpactWall),
  {ssr:false,loading:()=><SectionPlaceholder minHeight={420} label="Loading brand case studies…"/>},
);

export function LazyHubNetworkMap(props:{facilities?:FacilitySummary[];compact?:boolean;customHubs?:readonly StorefrontHub[]}) {
  return <DeferredMount minHeight={460} label="Loading logistics network map…">
    <HubNetworkMapDynamic {...props}/>
  </DeferredMount>;
}

export function LazySavingsCalculator(props:{compact?:boolean;rates?:SavingsModelOverrides}) {
  return <DeferredMount minHeight={420} label="Loading ROI calculator…">
    <SavingsCalculatorDynamic {...props}/>
  </DeferredMount>;
}

export function LazyFulfillmentConfigurator(props:{config?:FulfillmentBundleOverrides}) {
  return <DeferredMount minHeight={440} label="Loading fulfillment bundle configurator…">
    <FulfillmentConfiguratorDynamic {...props}/>
  </DeferredMount>;
}

export function LazyMarketplaceGrader(props:{title?:string;config?:GraderCustomConfig}) {
  return <DeferredMount minHeight={420} label="Loading readiness grader…">
    <MarketplaceGraderDynamic {...props}/>
  </DeferredMount>;
}

export function LazyPalletPreviewer(props:{initialSpec?:string;productTitle?:string;crossSellProducts?:readonly CrossSellProduct[]}) {
  return <DeferredMount minHeight={480} label="Loading 3D pallet previewer…">
    <PalletPreviewerDynamic {...props}/>
  </DeferredMount>;
}

export function LazyFacilityTour(props:ComponentProps<typeof FacilityTourDynamic>) {
  return <DeferredMount minHeight={460} label="Loading guided facility tour…">
    <FacilityTourDynamic {...props}/>
  </DeferredMount>;
}

export function LazyFulfillmentWalkthrough(props:{steps?:readonly WalkthroughStepCmsItem[]}={}) {
  return <DeferredMount minHeight={420} label="Loading fulfillment walkthrough…">
    <FulfillmentWalkthroughDynamic {...props}/>
  </DeferredMount>;
}

export function LazyImpactWall(props:{limit?:number;caseStudies?:readonly BrandCaseStudy[]}) {
  return <DeferredMount minHeight={420} label="Loading brand case studies…">
    <ImpactWallDynamic {...props}/>
  </DeferredMount>;
}
