import assert from 'node:assert/strict';
import {test} from 'node:test';
import {canInitializeWarehouseWebGL,canLoadWarehouseScene} from '@frontend/lib/warehouse-hero-policy';
import {canAutoAdvance,HERO_SLIDE_INTERVAL_MS,SLIDE_INTERVAL_MS,wrapSlide} from '@frontend/lib/slideshow-policy';
import {HERO_3D_SLIDES,HERO_BANNER_SLIDES,HERO_SLIDES,OPERATIONS_SLIDES,homepageHeroSlides} from '@shared/hero-media';
import {isSafeInternalPath} from '@shared/url-safety';
import {visuals} from '@shared/visuals';
import existingCatalogue from '@shared/stock-photography.json';
import {access,readFile} from 'node:fs/promises';

test('warehouse hero preserves the photo on motion-reduced, data-saving and constrained devices',()=>{
  const desktop={reducedMotion:false,saveData:false,connection:'4g',memory:8,cores:8};
  assert.equal(canLoadWarehouseScene(desktop),true);
  assert.equal(canLoadWarehouseScene({...desktop,reducedMotion:true}),false);
  assert.equal(canLoadWarehouseScene({...desktop,saveData:true}),false);
  for(const connection of ['slow-2g','2g','3g'])assert.equal(canLoadWarehouseScene({...desktop,connection}),false);
  assert.equal(canLoadWarehouseScene({...desktop,memory:4}),false);
  assert.equal(canLoadWarehouseScene({...desktop,cores:2}),false);
  assert.equal(canLoadWarehouseScene({reducedMotion:false}),true);
});

test('warehouse hero detects missing WebGL and releases a successful probe',()=>{
  assert.equal(canInitializeWarehouseWebGL({getContext:()=>null}),false);
  assert.equal(canInitializeWarehouseWebGL({getContext:()=>{throw new Error('WebGL is disabled');}}),false);
  let released=false;
  const canvas={getContext:()=>({getExtension:()=>({loseContext:()=>{released=true;}})})};
  assert.equal(canInitializeWarehouseWebGL(canvas),true);
  assert.equal(released,true);
});

test('manual previous, next and direct navigation wrap within each photo set',()=>{
  for(const count of [HERO_SLIDES.length,OPERATIONS_SLIDES.length]){
    assert.equal(wrapSlide(0-1,count),count-1);
    assert.equal(wrapSlide(count-1+1,count),0);
    assert.equal(wrapSlide(3,count),3);
    assert.equal(wrapSlide(count*2+2,count),2);
  }
  assert.equal(wrapSlide(-1,0),0);
});

test('photo autoplay runs every 1.8 seconds only when the slideshow is visible and eligible',()=>{
  assert.equal(SLIDE_INTERVAL_MS,1800);
  const ready={playing:true,active:true,visible:true,reducedMotion:false,hovered:false,focused:false,loading:false,count:6};
  assert.equal(canAutoAdvance(ready),true);
  for(const flag of ['playing','active','visible','reducedMotion','hovered','focused','loading'] as const)
    assert.equal(canAutoAdvance({...ready,[flag]:!ready[flag]}),false,flag);
  assert.equal(canAutoAdvance({...ready,count:1}),false);
});

test('the hero includes every curated photo once and retains unique configured cover images',async()=>{
  assert.equal(HERO_SLIDES.length,14);
  assert.equal(OPERATIONS_SLIDES.length,8);
  assert.equal(new Set(HERO_SLIDES.map(slide=>slide.src)).size,HERO_SLIDES.length);
  assert.equal(new Set(HERO_SLIDES.map(slide=>slide.id)).size,HERO_SLIDES.length);
  assert.deepEqual(HERO_SLIDES.slice(-OPERATIONS_SLIDES.length),OPERATIONS_SLIDES);
  const sources=await readFile('public/photography/home-showcase/SOURCES.md','utf8');
  const sourcePages=[...sources.matchAll(/https:\/\/www\.pexels\.com\/photo\/\d+\//g)].map(match=>match[0]);
  assert.equal(new Set(sourcePages).size,HERO_SLIDES.length);
  for(const source of sourcePages)assert.ok(!existingCatalogue.some(image=>image.source===source));
  const configured={src:'/uploads/facility.webp',alt:'A dispatch floor'};
  assert.equal(homepageHeroSlides(configured)[0].src,configured.src);
  assert.deepEqual(homepageHeroSlides(configured).slice(1),HERO_SLIDES);
  assert.equal(homepageHeroSlides(configured,[configured.src])[0].src,HERO_SLIDES[0].src);
  assert.equal(homepageHeroSlides({src:OPERATIONS_SLIDES[0].src,alt:'Duplicate'})[0].src,HERO_SLIDES[0].src);
  assert.equal(homepageHeroSlides({...configured,mobile:HERO_SLIDES[0].src}),HERO_SLIDES);
});

test('the hero 3D render catalogue provides unique, existing 3D warehouse visuals',async()=>{
  assert.equal(HERO_3D_SLIDES.length,6);
  assert.equal(new Set(HERO_3D_SLIDES.map(slide=>slide.src)).size,HERO_3D_SLIDES.length);
  assert.equal(new Set(HERO_3D_SLIDES.map(slide=>slide.id)).size,HERO_3D_SLIDES.length);
  for(const slide of HERO_3D_SLIDES)await access('public'+slide.src);
});

test('split hero banner defines 5 unique ZYNTEK slides with highlights, valid CTAs, and 1.8s autoplay',async()=>{
  assert.equal(HERO_SLIDE_INTERVAL_MS,SLIDE_INTERVAL_MS);
  assert.equal(HERO_BANNER_SLIDES.length,5);
  assert.equal(new Set(HERO_BANNER_SLIDES.map(s=>s.id)).size,5);
  assert.equal(new Set(HERO_BANNER_SLIDES.map(s=>s.src)).size,5);

  const opsSrcs=new Set(OPERATIONS_SLIDES.map(s=>s.src));
  const editorialSrcs=new Set(Object.values(visuals).map(v=>v.src));

  for(const slide of HERO_BANNER_SLIDES) {
    assert.ok(slide.eyebrow.trim().length>=4);
    assert.ok(slide.title.trim().length>=10);
    assert.ok(slide.subtitle.trim().length>=20);
    assert.ok((slide.highlights?.length??0)>=2&&(slide.highlights?.length??0)<=3);
    assert.ok(slide.cta?.label&&isSafeInternalPath(slide.cta.href),`Unsafe primary CTA href: ${slide.cta?.href}`);
    assert.ok(
      slide.secondaryCta?.label&&isSafeInternalPath(slide.secondaryCta.href),
      `Unsafe secondary CTA href: ${slide.secondaryCta?.href}`,
    );
    assert.ok(!opsSrcs.has(slide.src),`Hero banner slide ${slide.id} must not collide with OPERATIONS_SLIDES`);
    assert.ok(!editorialSrcs.has(slide.src),`Hero banner slide ${slide.id} must not collide with editorial visuals`);
    assert.ok(!slide.title.includes('From Listing Onboarding'),'Hero banner copy must stay original to ZYNTEK');
    await access('public'+slide.src);
  }
});
