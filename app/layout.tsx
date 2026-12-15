import type {Metadata} from 'next';
import {Inter} from 'next/font/google';
import {AppProviders} from '@frontend/components/app-providers';
import {resolveSiteBaseUrl} from '@shared/seo-helpers';
import '@frontend/styles/globals.css';
import '@frontend/styles/cinematic.css';

const inter=Inter({
  subsets:['latin'],
  weight:['400','500','600','700'],
  variable:'--font-inter',
  display:'swap',
});

export const metadata:Metadata={
  metadataBase:new URL(resolveSiteBaseUrl()),
  title:{default:'ZYNTEK',template:'%s | ZYNTEK'},
  description:'Marketplace management, warehousing and fulfillment for online sellers.',
};

const themeBootstrap=`try{var s=localStorage.getItem('zyntekTheme')||localStorage.getItem('zyntekAdminTheme');var d=s==='dark';var r=document.documentElement;r.dataset.theme=d?'dark':'light';r.style.colorScheme=d?'dark':'light';}catch(e){}`;

export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="en" className={inter.variable} data-scroll-behavior="smooth" suppressHydrationWarning>
    <head>
      <script dangerouslySetInnerHTML={{__html:themeBootstrap}}/>
    </head>
    <body suppressHydrationWarning><a className="skip" href="#main">Skip to content</a><AppProviders>{children}</AppProviders></body>
  </html>;
}
