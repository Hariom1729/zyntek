import {revalidatePath} from 'next/cache';

/**
 * Revalidate affected public and admin Next.js routes after any admin mutation.
 * Wrapped in try/catch so unit tests running outside Next.js request context never throw.
 */
export function revalidateStorefront(kind:string,key?:string) {
  const paths=new Set<string>(['/','/admin','/admin/control-center']);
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
  } else if(kind==='settings') {
    paths.add('/services');
    paths.add('/products');
    paths.add('/warehouses');
    paths.add('/about');
    paths.add('/contact');
  }
  try {
    for(const p of paths) revalidatePath(p);
  } catch {
    // Ignore outside Next.js server request context (e.g. direct node:test scripts)
  }
}
