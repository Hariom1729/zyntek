import type {MetadataRoute} from 'next';
import {ROBOTS_DISALLOW_PATHS,resolveAbsoluteUrl} from '@shared/seo-helpers';

export default function robots():MetadataRoute.Robots {
  return {
    rules:{
      userAgent:'*',
      allow:'/',
      disallow:[...ROBOTS_DISALLOW_PATHS],
    },
    sitemap:resolveAbsoluteUrl('/sitemap.xml'),
  };
}
