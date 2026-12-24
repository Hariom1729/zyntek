export type StorefrontLocale='en'|'hi';

export const LOCALE_STORAGE_KEY='zyntekLocale';
export const LOCALE_CHANGE_EVENT='zyntek-locale-changed';

export function localeToVoiceLocale(locale:StorefrontLocale):'en-IN'|'hi-IN' {
  return locale==='hi'?'hi-IN':'en-IN';
}

export const STOREFRONT_DICTIONARY={
  // Navigation
  'nav.home':{en:'Home',hi:'होम'},
  'nav.services':{en:'Services',hi:'सेवाएं'},
  'nav.warehouseBooking':{en:'Warehouse Booking',hi:'वेयरहाउस बुकिंग'},
  'nav.products':{en:'Products',hi:'उत्पाद'},
  'nav.calculators':{en:'Calculators',hi:'कैलकुलेटर'},
  'nav.tools':{en:'Tools',hi:'टूल्स'},
  'nav.about':{en:'About',hi:'हमारे बारे में'},
  'nav.contact':{en:'Contact',hi:'संपर्क'},
  'nav.track':{en:'Track Order / Booking',hi:'ऑर्डर / बुकिंग ट्रैक करें'},
  'nav.bookSlot':{en:'Book a Slot',hi:'स्लॉट बुक करें'},
  'nav.login':{en:'Login',hi:'लॉगिन'},

  // Core Homepage & Hero Headings / CTAs
  'home.heroPrimary':{en:'Book a Slot',hi:'स्लॉट बुक करें'},
  'home.heroSecondary':{en:'Explore Services',hi:'सेवाएं देखें'},
  'home.servicesKicker':{en:'Services',hi:'सेवाएं'},
  'home.servicesHeading':{en:'Support for every stage of selling online.',hi:'ऑनलाइन बिक्री के हर चरण के लिए पूरा सहयोग।'},
  'home.servicesLead':{en:'Streamline daily seller account operations, scale marketplace demand, and run organized warehouse fulfillment from one partner.',hi:'एक ही पार्टनर के साथ सेलर अकाउंट संचालन, मार्केटप्लेस ग्रोथ और व्यवस्थित वेयरहाउस फुलफिलमेंट चलाएं।'},
  'home.viewAllServices':{en:'View all services',hi:'सभी सेवाएं देखें'},
  'home.insideKicker':{en:'Inside ZYNTEK',hi:'ZYNTEK के अंदर'},
  'home.insideHeading':{en:'Built for scale, speed, and visibility.',hi:'स्केल, रफ़्तार और पारदर्शिता के लिए निर्मित।'},
  'home.insideLead':{en:'Follow the work behind an online order, from receiving to the loading dock.',hi:'रिसीविंग से लोडिंग डॉक तक ऑनलाइन ऑर्डर की हर प्रक्रिया देखें।'},
  'home.storageKicker':{en:'Warehouse booking',hi:'वेयरहाउस बुकिंग'},
  'home.storageHeading':{en:'Select storage positions online.',hi:'ऑनलाइन स्टोरेज स्लॉट चुनें।'},
  'home.storageLead':{en:'Choose your facility, pick your dates on the interactive warehouse floor map, and confirm receiving appointments with transparent GST pricing.',hi:'अपना वेयरहाउस चुनें, इंटरैक्टिव फ्लोर मैप पर तारीखें और स्लॉट देखें, और स्पष्ट GST बिलिंग के साथ बुकिंग कन्फर्म करें।'},
  'home.exploreWarehouses':{en:'Explore warehouses',hi:'वेयरहाउस देखें'},
  'home.productsKicker':{en:'Catalogue',hi:'कैटलॉग'},
  'home.productsHeading':{en:'Featured products',hi:'प्रमुख उत्पाद'},
  'home.browseProducts':{en:'Browse products',hi:'सभी उत्पाद देखें'},
  'home.faqsHeading':{en:'Frequently asked questions.',hi:'अक्सर पूछे जाने वाले प्रश्न।'},
  'home.getStarted':{en:'Get started',hi:'शुरू करें'},

  // Track page
  'track.title':{en:'Track Order & Warehouse Booking',hi:'ऑर्डर और वेयरहाउस बुकिंग ट्रैक करें'},
  'track.subtitle':{en:'Verify your reference ID with your registered email or last 4 phone digits to view live status and confirmation receipts.',hi:'लाइव स्थिति और पुष्टि रसीद देखने के लिए अपनी रेफरेंस आईडी को रजिस्टर्ड ईमेल या फ़ोन के अंतिम 4 अंकों से सत्यापित करें।'},

  // Footer groups
  'footer.services':{en:'Services',hi:'सेवाएं'},
  'footer.explore':{en:'Explore',hi:'एक्सप्लोर करें'},
  'footer.contact':{en:'Contact',hi:'संपर्क'},
  'footer.warehouses':{en:'Warehouses',hi:'वेयरहाउस'},
  'footer.howItWorks':{en:'How it works',hi:'कैसे काम करता है'},
  'footer.resources':{en:'Resources',hi:'प्लेबुक्स व गाइड्स'},
  'footer.faqs':{en:'FAQs',hi:'सामान्य प्रश्न'},
} as const;

export type TranslationKey=keyof typeof STOREFRONT_DICTIONARY;
export type I18nOverrideMap=Record<string,{en?:string;hi?:string}>;

export function isTranslationKey(value:string):value is TranslationKey {
  return Object.prototype.hasOwnProperty.call(STOREFRONT_DICTIONARY,value);
}

export function translateKey(
  locale:StorefrontLocale,
  key:TranslationKey,
  fallback?:string,
  overrides?:I18nOverrideMap,
):string {
  const override=overrides?.[key]?.[locale]?.trim();
  if(override)return override;
  const entry=STOREFRONT_DICTIONARY[key];
  if(!entry)return fallback??key;
  return entry[locale]??entry.en;
}
