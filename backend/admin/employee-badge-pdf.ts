import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { getEmployeeById } from './employees';
import type { EmployeeDto } from '@shared/employee-attendance-shared';

if (typeof window !== 'undefined') {
  throw new Error('backend/admin/employee-badge-pdf.ts is strictly server-only and must never be imported in client code.');
}

const cleanAscii = (value: unknown): string =>
  String(value ?? '')
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export async function generateEmployeeBadgePdf(employeeId: string): Promise<{
  pdf: Uint8Array;
  employee: EmployeeDto;
}> {
  const employee = await getEmployeeById(employeeId);

  const doc = await PDFDocument.create();
  // Clean CR80-proportioned portrait printable card (324 x 486 pt)
  const width = 324;
  const height = 486;
  const page = doc.addPage([width, height]);
  doc.setTitle(`ZYNTEK ID Badge - ${cleanAscii(employee.employeeCode)}`);

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pearlBg = rgb(0.98, 0.98, 0.968);
  const white = rgb(1, 1, 1);
  const charcoal = rgb(0.11, 0.11, 0.11);
  const muted = rgb(0.42, 0.42, 0.42);
  const gold = rgb(0.773, 0.627, 0.349);
  const border = rgb(0.84, 0.83, 0.80);

  // Outer card background
  page.drawRectangle({ x: 0, y: 0, width, height, color: pearlBg });
  page.drawRectangle({ x: 14, y: 14, width: width - 28, height: height - 28, color: white, borderColor: border, borderWidth: 1 });

  // Header band
  page.drawRectangle({ x: 14, y: height - 86, width: width - 28, height: 72, color: charcoal });
  page.drawRectangle({ x: 14, y: height - 88, width: width - 28, height: 2, color: gold });

  page.drawText('ZYNTEK.', { x: 28, y: height - 46, size: 20, font: bold, color: white });
  page.drawText('AUTHORIZED PERSONNEL ID CARD', { x: 28, y: height - 66, size: 8.5, font: bold, color: gold });
  page.drawText(cleanAscii(`v${employee.badgeVersion} · ${employee.status}`), {
    x: width - 86,
    y: height - 44,
    size: 8.5,
    font: bold,
    color: white,
  });

  // Identity header block
  let y = height - 118;
  page.drawText(cleanAscii(employee.employeeCode), { x: 28, y, size: 11, font: bold, color: gold });
  y -= 22;
  page.drawText(cleanAscii(employee.fullName).slice(0, 32), { x: 28, y, size: 16, font: bold, color: charcoal });
  y -= 16;
  page.drawText(cleanAscii(employee.roleTitle).slice(0, 40), { x: 28, y, size: 10, font: regular, color: muted });
  y -= 14;
  page.drawText(cleanAscii(`Dept: ${employee.department}`).slice(0, 44), { x: 28, y, size: 9, font: bold, color: charcoal });

  // Divider
  y -= 12;
  page.drawLine({ start: { x: 28, y }, end: { x: width - 28, y }, thickness: 0.75, color: border });

  // Metadata rows
  y -= 18;
  page.drawText(cleanAscii(`Facility / Hub: ${employee.warehouseId || 'Pan-India / HQ'}`).slice(0, 45), {
    x: 28,
    y,
    size: 9,
    font: regular,
    color: charcoal,
  });
  y -= 14;
  page.drawText(cleanAscii(`Shift Hours (IST): ${employee.shiftStart} - ${employee.shiftEnd}`).slice(0, 45), {
    x: 28,
    y,
    size: 9,
    font: regular,
    color: charcoal,
  });

  // Scannable vector QR Matrix (4-module white quiet zone for instant camera acquisition)
  const qr = QRCode.create(employee.badgeToken, { errorCorrectionLevel: 'M' });
  const modulesCount = qr.modules.size;
  const qrBoxSize = 172;
  const quietZone = 14;
  const cellSize = (qrBoxSize - quietZone * 2) / modulesCount;
  const boxX = (width - qrBoxSize) / 2;
  const boxY = 58;

  page.drawRectangle({
    x: boxX,
    y: boxY,
    width: qrBoxSize,
    height: qrBoxSize,
    color: white,
    borderColor: charcoal,
    borderWidth: 1,
  });

  for (let row = 0; row < modulesCount; row++) {
    for (let col = 0; col < modulesCount; col++) {
      if (qr.modules.data[row * modulesCount + col]) {
        page.drawRectangle({
          x: boxX + quietZone + col * cellSize,
          y: boxY + qrBoxSize - quietZone - (row + 1) * cellSize,
          width: cellSize + 0.05,
          height: cellSize + 0.05,
          color: charcoal,
        });
      }
    }
  }

  page.drawText('SCAN AT SYSTEM CAMERA TERMINAL · HMAC-SHA256 SIGNED', {
    x: 34,
    y: 38,
    size: 7.5,
    font: bold,
    color: muted,
  });
  page.drawText(`ID Reference: ${cleanAscii(employee.employeeCode)} · Rev ${employee.badgeVersion}`, {
    x: 92,
    y: 25,
    size: 7.5,
    font: regular,
    color: muted,
  });

  return { pdf: await doc.save(), employee };
}
