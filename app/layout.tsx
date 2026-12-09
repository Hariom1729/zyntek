import type {Metadata} from 'next';
import {AppProviders} from '@/components/app-providers';
import './globals.css';
import './cinematic.css';
import './operations.css';
import './warehouse-spaces.css';
export const metadata:Metadata={
  metadataBase:new URL(process.env.APP_URL??'http://localhost:3000'),
  title:'ZYNTEK',
  description:'Marketplace management, warehousing and fulfillment for online sellers.',
};
const themeBootstrap=`try{var s=localStorage.getItem('zyntekTheme')||localStorage.getItem('zyntekAdminTheme');var d=s==='dark';var r=document.documentElement;r.dataset.theme=d?'dark':'light';r.style.colorScheme=d?'dark':'light';}catch(e){}`;
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{__html:themeBootstrap}}/></head>
    <body><a className="skip" href="#main">Skip to content</a><AppProviders>{children}</AppProviders></body>
  </html>;
}
