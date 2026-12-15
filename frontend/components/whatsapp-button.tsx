'use client';

import {MessageCircle} from 'lucide-react';
import {buildWhatsAppUrl} from '@shared/whatsapp-shared';

export type WhatsAppButtonProps={
  phone?:string|null;
  enabled?:boolean;
  message:string;
  label?:string;
  variant?:'button'|'secondary'|'inline'|'compact';
  className?:string;
  ariaLabel?:string;
};

/**
 * Contextual Click-to-WhatsApp button.
 * Styled with restrained Light Mode surfaces and strict monochrome Dark Mode
 * (zero neon green glows or bright green backgrounds in Dark Mode).
 */
export function WhatsAppButton({
  phone,
  enabled=true,
  message,
  label='Inquire on WhatsApp',
  variant='secondary',
  className='',
  ariaLabel,
}:WhatsAppButtonProps) {
  if(!enabled)return null;
  const href=buildWhatsAppUrl(phone,message);
  if(!href)return null;

  const variantClass=
    variant==='inline'
      ?'text-link wa-inline-link'
      :variant==='compact'
        ?'button secondary small wa-cta wa-cta-compact'
        :variant==='button'
          ?'button wa-cta'
          :'button secondary wa-cta';

  return <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className={[variantClass,className].filter(Boolean).join(' ')}
    aria-label={ariaLabel||`${label} (opens WhatsApp in a new tab)`}
  >
    <MessageCircle size={variant==='compact'||variant==='inline'?15:16} aria-hidden="true"/>
    <span>{label}</span>
  </a>;
}
