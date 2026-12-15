import {revalidatePath,revalidateTag} from 'next/cache';

/**
 * Revalidate affected public and admin Next.js routes AND unstable_cache tags immediately
 * (`{ expire: 0 }`) after any admin or checkout mutation.
 * Wrapped in try/catch so unit tests running outside Next.js request context never throw.
 */
export function revalidateStorefront(kind:string,key?:string) {
  const paths=new Set<string>(['/','/admin','/admin/control-center']);
  const tags=new Set<string>(['entry:'+kind]);
  if(key)tags.add(`entry:${kind}:${key}`);

  if(kind==='service'||kind==='category') {
    paths.add('/services');
    paths.add('/marketplace-management');
    paths.add('/growth-services');
    paths.add('/fulfillment');
    if(key)paths.add('/services/'+key);
  } else if(kind==='product') {
    paths.add('/products');
    if(key)paths.add('/products/'+key);
  } else if(kind==='warehouse'||kind==='slot') {
    tags.add('warehouse-layouts');
    tags.add('entry:warehouse');
    paths.add('/warehouses');
    paths.add('/warehouse-booking');
    if(key){
      paths.add('/warehouses/'+key);
      paths.add('/warehouse-booking/'+key+'/map');
    }
  } else if(kind==='faq') {
    paths.add('/faq');
  } else if(kind==='blog') {
    paths.add('/blog');
    if(key)paths.add('/blog/'+key);
  } else if(kind==='legal'&&key) {
    paths.add('/'+key);
  } else if(kind==='media') {
    tags.add('entry:media');
    paths.add('/services');
    paths.add('/products');
    paths.add('/warehouses');
  } else if(kind==='seo'||kind==='chatbot') {
    if(key)paths.add(key);
  } else if(kind==='cms_module') {
    if(key)tags.add(`cms_module:${key}`);
    if(key==='marketplace_catalog') {
      paths.add('/quick-commerce');
      paths.add('/reconciliation');
      paths.add('/services');
    } else if(key==='home_media_walkthrough'||key==='tech_stack_leadership') {
      paths.add('/');
    } else if(key==='network_cases_workflow') {
      paths.add('/warehouses');
      paths.add('/about');
      paths.add('/how-it-works');
    } else if(key==='readiness_grader') {
      paths.add('/marketplace-management');
      paths.add('/growth-services');
    } else if(key==='seller_playbooks') {
      paths.add('/blog');
    } else if(key==='dock_defaults') {
      paths.add('/seller');
      paths.add('/account');
      paths.add('/warehouses');
    } else if(key==='navigation_i18n') {
      paths.add('/services');
      paths.add('/products');
      paths.add('/warehouses');
      paths.add('/warehouse-booking');
      paths.add('/calculators');
      paths.add('/quick-commerce');
      paths.add('/reconciliation');
      paths.add('/how-it-works');
      paths.add('/blog');
      paths.add('/faq');
      paths.add('/about');
      paths.add('/contact');
      paths.add('/track');
    }
  } else if(kind==='settings'||kind==='site_config'||kind==='bulk_pricing') {
    tags.add('entry:settings');
    tags.add('entry:site_config');
    tags.add('entry:website');
    tags.add('entry:settings:website');
    tags.add('entry:settings:site_config');
    if(kind==='bulk_pricing') {
      tags.add('entry:service');
      tags.add('entry:product');
      tags.add('entry:warehouse');
      tags.add('warehouse-layouts');
    }
    paths.add('/services');
    paths.add('/marketplace-management');
    paths.add('/growth-services');
    paths.add('/fulfillment');
    paths.add('/products');
    paths.add('/warehouses');
    paths.add('/warehouse-booking');
    paths.add('/calculators');
    paths.add('/quick-commerce');
    paths.add('/reconciliation');
    paths.add('/how-it-works');
    paths.add('/faq');
    paths.add('/about');
    paths.add('/contact');
    paths.add('/cart');
  }
  try {
    for(const tag of tags) revalidateTag(tag,{expire:0});
    for(const p of paths) revalidatePath(p);
    if(kind==='settings'||kind==='site_config'||kind==='bulk_pricing'||(kind==='cms_module'&&key==='navigation_i18n')) {
      revalidatePath('/','layout');
    }
  } catch {
    // Ignore outside Next.js server request context (e.g. direct node:test scripts)
  }
}
