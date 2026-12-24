'use client';

import {
  Archive,
  Camera,
  Code2,
  Combine,
  Crop,
  FileCode2,
  FileDigit,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  Grid,
  Hash,
  Image as ImageIcon,
  Images,
  KeyRound,
  Lock,
  Minimize2,
  PenLine,
  Presentation,
  RotateCw,
  ScanText,
  Scissors,
  ShieldAlert,
  Sparkles,
  SquareCheckBig,
  Stamp,
  Trash2,
  Workflow,
  Wrench,
} from 'lucide-react';

export function PdfToolIcon({ iconKey, size = 18 }: { iconKey: string; size?: number }) {
  switch (iconKey) {
    case 'merge':
      return <Combine size={size} aria-hidden="true" />;
    case 'split':
      return <Scissors size={size} aria-hidden="true" />;
    case 'trash':
      return <Trash2 size={size} aria-hidden="true" />;
    case 'extract':
      return <FileDigit size={size} aria-hidden="true" />;
    case 'grid':
      return <Grid size={size} aria-hidden="true" />;
    case 'camera':
      return <Camera size={size} aria-hidden="true" />;
    case 'compress':
      return <Minimize2 size={size} aria-hidden="true" />;
    case 'repair':
      return <Wrench size={size} aria-hidden="true" />;
    case 'ocr':
      return <ScanText size={size} aria-hidden="true" />;
    case 'image':
      return <ImageIcon size={size} aria-hidden="true" />;
    case 'imageExport':
      return <Images size={size} aria-hidden="true" />;
    case 'word':
      return <FileText size={size} aria-hidden="true" />;
    case 'excel':
      return <FileSpreadsheet size={size} aria-hidden="true" />;
    case 'ppt':
      return <Presentation size={size} aria-hidden="true" />;
    case 'code':
      return <Code2 size={size} aria-hidden="true" />;
    case 'archive':
      return <Archive size={size} aria-hidden="true" />;
    case 'markdown':
      return <FileCode2 size={size} aria-hidden="true" />;
    case 'rotate':
      return <RotateCw size={size} aria-hidden="true" />;
    case 'hash':
      return <Hash size={size} aria-hidden="true" />;
    case 'stamp':
      return <Stamp size={size} aria-hidden="true" />;
    case 'crop':
      return <Crop size={size} aria-hidden="true" />;
    case 'edit':
      return <PenLine size={size} aria-hidden="true" />;
    case 'form':
      return <SquareCheckBig size={size} aria-hidden="true" />;
    case 'sign':
      return <PenLine size={size} aria-hidden="true" />;
    case 'redact':
      return <ShieldAlert size={size} aria-hidden="true" />;
    case 'compare':
      return <GitCompareArrows size={size} aria-hidden="true" />;
    case 'lock':
      return <Lock size={size} aria-hidden="true" />;
    case 'unlock':
      return <KeyRound size={size} aria-hidden="true" />;
    case 'workflow':
      return <Workflow size={size} aria-hidden="true" />;
    case 'summarize':
      return <Sparkles size={size} aria-hidden="true" />;
    default:
      return <FileText size={size} aria-hidden="true" />;
  }
}
