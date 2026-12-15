import { Problem } from '@shared/errors';

export const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export function hasMatchingMagicBytes(
  bytes: Buffer,
  declaredMime: string,
  options?: { allowPdf?: boolean; allowAvif?: boolean },
): boolean {
  if (!bytes || bytes.length < 4) return false;

  if (declaredMime === 'image/png') {
    return (
      bytes.length >= 8 &&
      bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    );
  }

  if (declaredMime === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (declaredMime === 'image/webp') {
    return (
      bytes.length >= 12 &&
      bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
      bytes.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }

  if (declaredMime === 'application/pdf') {
    if (!options?.allowPdf) return false;
    return bytes.length >= 5 && bytes.subarray(0, 5).toString('ascii') === '%PDF-';
  }

  if (declaredMime === 'image/avif') {
    if (!options?.allowAvif) return false;
    if (bytes.length < 12) return false;
    if (bytes.subarray(4, 8).toString('ascii') !== 'ftyp') return false;
    const brand = bytes.subarray(8, 12).toString('ascii');
    return ['avif', 'avis', 'mif1'].includes(brand);
  }

  return false;
}

export function validateUploadedFileBytes(
  bytes: Buffer,
  declaredMime: string,
  options?: { maxBytes?: number; allowPdf?: boolean; allowAvif?: boolean },
): void {
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_UPLOAD_BYTES;
  if (!bytes || bytes.length === 0) {
    throw new Problem('Uploaded file is empty.', 400);
  }
  if (bytes.length > maxBytes) {
    throw new Problem('Files must be 10 MB or smaller.', 413);
  }
  if (!hasMatchingMagicBytes(bytes, declaredMime, options)) {
    throw new Problem('Uploaded file content does not match its declared type.', 400);
  }
}
