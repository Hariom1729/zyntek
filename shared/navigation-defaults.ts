export type NavigationLinkItem={
  key:string;
  label:string;
  href:string;
  enabled:boolean;
};

export type ServicesDropdownExtra={
  title:string;
  description:string;
  href:string;
};

export type FooterColumn={
  id:string;
  title:string;
  links:{label:string;href:string}[];
};

export type I18nOverrideEntry={
  en?:string;
  hi?:string;
};

export type NavigationI18nDefaults={
  headerNav:NavigationLinkItem[];
  toolsMenuEnabled:boolean;
  servicesDropdownExtras:ServicesDropdownExtra[];
  footerColumns:FooterColumn[];
  i18nOverrides:Record<string,I18nOverrideEntry>;
};

export const DEFAULT_NAVIGATION_I18N:NavigationI18nDefaults={
  headerNav:[
    {key:'nav.home',label:'Home',href:'/',enabled:true},
    {key:'nav.warehouseBooking',label:'Warehouse Booking',href:'/warehouse-booking',enabled:true},
    {key:'nav.products',label:'Products',href:'/products',enabled:true},
    {key:'nav.calculators',label:'Calculators',href:'/calculators',enabled:true},
    {key:'nav.about',label:'About',href:'/about',enabled:true},
    {key:'nav.contact',label:'Contact',href:'/contact',enabled:true},
  ],
  toolsMenuEnabled:true,
  servicesDropdownExtras:[
    {title:'Quick Commerce Hub',description:'Blinkit, Zepto, Instamart & 10-minute dark-store fulfillment.',href:'/quick-commerce'},
    {title:'Account Reconciliation',description:'Payment, return, weight-overcharge, claim & GST recovery.',href:'/reconciliation'},
  ],
  footerColumns:[
    {
      id:'marketplace-management',
      title:'Marketplace Management',
      links:[
        {label:'Marketplace Operations',href:'/marketplace-management'},
        {label:'Ecommerce Growth Services',href:'/growth-services'},
        {label:'Amazon Account Management',href:'/services/amazon-account-management'},
        {label:'Flipkart Account Management',href:'/services/flipkart-account-management'},
        {label:'All Seller Services',href:'/services'},
      ],
    },
    {
      id:'quick-commerce',
      title:'Quick Commerce',
      links:[
        {label:'Quick Commerce Hub',href:'/quick-commerce'},
        {label:'Blinkit Profit Calculator',href:'/calculators/blinkit'},
        {label:'Zepto Profit Calculator',href:'/calculators/zepto'},
        {label:'Instamart Profit Calculator',href:'/calculators/swiggy-instamart'},
        {label:'Fulfillment & Dark-Store Prep',href:'/fulfillment'},
      ],
    },
    {
      id:'warehouse-fulfillment',
      title:'Warehouse & Fulfillment',
      links:[
        {label:'Book Warehouse Slots',href:'/warehouse-booking'},
        {label:'Warehouse Directory',href:'/warehouses'},
        {label:'Packaging & Supplies (50+)',href:'/products'},
        {label:'How It Works',href:'/how-it-works'},
        {label:'Track Order / Booking',href:'/track'},
      ],
    },
    {
      id:'reconciliation-calculators',
      title:'Reconciliation & Calculators',
      links:[
        {label:'Account Reconciliation',href:'/reconciliation'},
        {label:'All 11 Seller Calculators',href:'/calculators'},
        {label:'Amazon India Calculator',href:'/calculators/amazon-india'},
        {label:'Flipkart Fee Calculator',href:'/calculators/flipkart'},
        {label:'Meesho Profit Calculator',href:'/calculators/meesho'},
        {label:'Amazon UAE & Noon (AED)',href:'/calculators/amazon-uae'},
        {label:'Free PDF Tools Suite (33)',href:'/tools'},
        {label:'Merge & Compress PDF',href:'/tools/merge-pdf'},
      ],
    },
    {
      id:'resources-policies',
      title:'Resources & Policies',
      links:[
        {label:'Seller Playbooks',href:'/blog'},
        {label:'FAQs',href:'/faq'},
        {label:'About ZYNTEK',href:'/about'},
        {label:'Contact Team',href:'/contact'},
        {label:'Privacy Policy',href:'/privacy-policy'},
        {label:'Terms & Conditions',href:'/terms'},
      ],
    },
  ],
  i18nOverrides:{},
};
