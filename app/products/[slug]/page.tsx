import type {Metadata} from 'next';
import Link from 'next/link';
import {notFound,permanentRedirect} from 'next/navigation';
import {ArrowRight} from 'lucide-react';
import {active,type Row} from '@backend/db/db';
import {cachedEntryGet,cachedEntryList} from '@backend/api/public-cache';
import {amountINR,currentRate} from '@backend/commerce/commerce';
import {cataloguePhotos,decorateCatalogue} from '@backend/ops/catalogue-media';
import {resolvedVisual} from '@backend/ops/media';
import {RelatedRail} from '@frontend/components/cinematic';
import {PinCodeReachStrip} from '@frontend/components/hub-network-map';
import {LazyPalletPreviewer} from '@frontend/components/lazy-storefront';
import {ProductDetail} from '@frontend/components/product-detail';
import {PageIntro,ProductCard,PublicFrame,cleanRows} from '@frontend/components/public';
import {WhatsAppButton} from '@frontend/components/whatsapp-button';
import {buildProductWhatsAppMessage} from '@shared/whatsapp-shared';
import {buildBreadcrumbNode,buildProductJsonLd} from '@shared/seo-helpers';
import {buildCompanySchema,buildRouteMetadata,getCrossSellProducts,getRouteShellData,JsonLdScript} from '@backend/api/page-loaders';

export const dynamic='force-dynamic';

type Props={
  params:Promise<{slug:string}>;
  searchParams:Promise<Record<string,string|string[]|undefined>>;
};

export async function generateMetadata({params}:Props):Promise<Metadata> {
  const {slug}=await params;
  return buildRouteMetadata(['products',slug]);
}

export default async function ProductDetailPage({params,searchParams}:Props) {
  const {slug}=await params;
  const rawQuery=await searchParams;
  const query=Object.fromEntries(Object.entries(rawQuery).map(([k,v])=>[k,Array.isArray(v)?v[0]:v]));
  const pathname=`/products/${slug}`;
  const [{site,current,assistant,assets,seo},item,prdRows]=await Promise.all([
    getRouteShellData(pathname),
    cachedEntryGet('product',slug),
    cachedEntryList('product'),
  ]);
  if(seo?.redirect&&seo.redirect!==pathname&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect))permanentRedirect(seo.redirect);
  if(!item||!active(item))notFound();

  const inStock=item.stock>0||item.variants?.some((variant:Row)=>variant.stock>0);
  const price=item.priceType!=='quote'?Number(currentRate(item)):null;
  const productImages=cataloguePhotos(item,assets);
  const variants=(item.variants??[]).map(({key,title,stock,sku,price:vPrice,imageMedia}:Row)=>({
    key,title,stock,sku,price:vPrice,image:resolvedVisual(assets,imageMedia),
  }));
  const decoratedAll=cleanRows(prdRows).map(row=>decorateCatalogue(row,assets));
  const related=decoratedAll.filter(row=>row.key!==slug&&row.category===item.category).slice(0,8);
  const crossSell=await getCrossSellProducts(assets,slug,decoratedAll);
  const quote=item.quotes!==false?<Link className="button" href={'/contact?service='+encodeURIComponent(item.title)}>Request a quote <ArrowRight size={16}/></Link>:undefined;
  const priceLabel=price==null?'Quote on request':amountINR(price*100);
  const whatsappMessage=buildProductWhatsAppMessage({
    title:item.title,
    sku:item.sku,
    priceLabel,
  });

  return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant} checkoutPage>
    <JsonLdScript items={[
      ...buildCompanySchema(site),
      buildBreadcrumbNode([{name:'Home',path:'/'},{name:'Product Catalogue',path:'/products'},{name:item.title,path:pathname}]),
      buildProductJsonLd({
        name:item.title,
        description:item.description,
        sku:item.sku,
        path:pathname,
        images:productImages.filter(photo=>photo.caption!=='Category illustration').map(photo=>photo.src),
        price,
        inStock,
      }),
    ]}/>
    <PageIntro label="Products" title={item.title} description={item.category}/>
    <ProductDetail product={item.key} images={productImages} variants={variants} minimum={item.minimum??1}
      price={price} initialVariant={query.variant} checkout={item.checkout&&price!=null&&inStock} quote={quote}>
      <h2>{price==null?'Request a quote':amountINR(price*100)}</h2>
      <p className={'stock-indicator'+(inStock?' is-in-stock':'')}><i aria-hidden="true"/>{inStock?'In stock':'Availability on request'} · SKU {item.sku}</p>
      <p>{item.description}</p>
      {item.specifications&&<><h3>Specifications</h3><p>{item.specifications}</p></>}
      <div className="product-whatsapp-row">
        <WhatsAppButton
          phone={site.whatsapp}
          enabled={site.whatsappEnabled!==false}
          message={whatsappMessage}
          label="Inquire on WhatsApp"
          variant="secondary"
        />
      </div>
      <PinCodeReachStrip productTitle={item.title}/>
      {(item.benefits?.length>0||item.shippingInfo||item.returnInfo)&&<div className="accordion-group">
        {item.benefits?.length>0&&<details><summary>Key benefits</summary><ul>{item.benefits.map((benefit:string)=><li key={benefit}>{benefit}</li>)}</ul></details>}
        {item.shippingInfo&&<details><summary>Shipping information</summary><p>{item.shippingInfo}</p></details>}
        {item.returnInfo&&<details><summary>Returns &amp; warranty</summary><p>{item.returnInfo}</p></details>}
      </div>}
    </ProductDetail>
    <section className="shell section"><LazyPalletPreviewer initialSpec={item.specifications} productTitle={item.title} crossSellProducts={crossSell}/></section>
    {!!related.length&&<section className="shell section"><h2>Related products</h2><RelatedRail>{related.map(row=><ProductCard key={row.key} item={row} disableParallax/>)}</RelatedRail></section>}
  </PublicFrame>;
}
