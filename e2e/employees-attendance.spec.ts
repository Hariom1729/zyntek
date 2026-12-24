import { expect, test } from '@playwright/test';
import { randomBytes, randomInt } from 'node:crypto';
import QRCode from 'qrcode';
import { db } from '@backend/db/db';
import {
  assertZeroHorizontalOverflow,
  attachStrictErrorListeners,
  gotoReady,
  readLocalOwnerCredentials,
  resetE2ERateLimits,
  waitForAppReady,
} from './helpers';

test.describe('Admin Employees QR ID Badges & Attendance Scanner (/admin/employees, /admin/attendance)', () => {
  const tag = randomBytes(3).toString('hex').toUpperCase();
  const createdEmployeeIds: string[] = [];

  test.beforeEach(async () => {
    await resetE2ERateLimits();
  });

  test.afterAll(async () => {
    await resetE2ERateLimits();
    if (createdEmployeeIds.length > 0) {
      await db.attendanceRecord.deleteMany({ where: { employeeId: { in: createdEmployeeIds } } }).catch(() => {});
      await db.employee.deleteMany({ where: { id: { in: createdEmployeeIds } } }).catch(() => {});
    }
  });

  test('owner creates employee, opens printable QR ID card, exports PDF, regenerates badge, and marks attendance', async ({
    page,
  }, testInfo) => {
    const tracker = attachStrictErrorListeners(page);
    const owner = await readLocalOwnerCredentials();

    await gotoReady(page, '/login');
    await page.locator('input[type="email"]').fill(owner.email);
    await page.locator('input[type="password"]').fill(owner.password);
    await page.getByRole('button', { name: /Sign in/i }).click();
    await page.waitForURL(/\/admin/, { timeout: 15_000 });
    await waitForAppReady(page);

    // 1. Navigate to /admin/employees
    const empRes = await gotoReady(page, '/admin/employees');
    expect(empRes?.status()).toBe(200);
    await expect(page.locator('#main')).toBeVisible();
    await assertZeroHorizontalOverflow(page, '/admin/employees');

    // Verify Dark & Light theme parity on /admin/employees
    const themeToggle = page
      .locator('button[aria-label*="theme" i], button[aria-label*="dark mode" i], button[aria-label*="light mode" i]')
      .first();
    await expect(themeToggle).toBeVisible();
    await themeToggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect
      .poll(() => page.locator('.ops-kpi-card').first().evaluate((el) => getComputedStyle(el).backgroundColor), {
        timeout: 4000,
      })
      .toBe('rgb(17, 17, 17)');
    await themeToggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // 2. Open Add Employee drawer and create a new employee
    await page.getByRole('button', { name: /Add Employee/i }).click();
    const drawer = page.getByRole('dialog', { name: /Add employee/i });
    await expect(drawer).toBeVisible();

    const phoneDigits = String(randomInt(6000000000, 9999999999));
    const employeeName = `E2E Staff ${tag} ${testInfo.project.name === 'mobile-chromium' ? 'M' : 'D'}`;
    await drawer.getByPlaceholder('e.g. Rajesh Kumar Verma').fill(employeeName);
    await drawer.getByPlaceholder('e.g. Dock Supervisor').fill('Gate QC Lead');
    await drawer.getByPlaceholder('+919876543210').fill(`+91${phoneDigits}`);
    await drawer.getByPlaceholder('staff@zyntek.in').fill(`e2e.staff.${tag.toLowerCase()}@example.invalid`);

    const [createResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/admin/employees') && r.request().method() === 'POST'),
      drawer.getByRole('button', { name: /Create & Issue QR Badge/i }).click(),
    ]);
    expect(createResp.status()).toBe(201);
    const createdEmp = (await createResp.json()) as { id: string; employeeCode: string; badgeVersion: number };
    createdEmployeeIds.push(createdEmp.id);
    expect(createdEmp.employeeCode).toMatch(/^ZYN-EMP-\d{3,}$/);

    const empRow = page.locator('tr', { hasText: createdEmp.employeeCode });
    await expect(empRow).toBeVisible();

    // 3. Open Printable QR ID Tag modal & verify crisp SVG + PDF export + badge regeneration
    await empRow.getByRole('button', { name: /ID Tag/i }).click();
    const badgeModal = page.getByRole('dialog', { name: new RegExp(`Printable QR ID Badge for ${employeeName}`) });
    await expect(badgeModal).toBeVisible();
    await expect(badgeModal.getByRole('img', { name: `Scannable attendance QR for ${createdEmp.employeeCode}` })).toBeVisible();

    const pdfResp = await page.request.get(`/api/admin/employees/${createdEmp.id}/badge-pdf`);
    expect(pdfResp.status()).toBe(200);
    expect(pdfResp.headers()['content-type']).toContain('application/pdf');
    const pdfBytes = await pdfResp.body();
    expect(pdfBytes.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    page.once('dialog', (dialog) => void dialog.accept());
    const [regenResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/admin/employees/${createdEmp.id}/regenerate-badge`)),
      badgeModal.getByRole('button', { name: /Regenerate Badge/i }).click(),
    ]);
    expect(regenResp.status()).toBe(200);
    const regenEmp = (await regenResp.json()) as { badgeToken: string; badgeVersion: number };
    await expect(badgeModal.locator('.emp-badge-rev')).toHaveText(`v${createdEmp.badgeVersion + 1}`);
    await badgeModal.getByRole('button', { name: /Close ID tag modal/i }).click();

    // 4. Mount a virtual webcam stream with the regenerated QR code placed off-center in the frame
    const qrMatrix = QRCode.create(regenEmp.badgeToken, { errorCorrectionLevel: 'M' });
    const qrPayload = {
      size: qrMatrix.modules.size,
      bits: Array.from(qrMatrix.modules.data, (v) => (v ? 1 : 0)),
    };
    await page.addInitScript(({ size, bits }) => {
      const fakeStream = (() => {
        let canvas: HTMLCanvasElement | null = null;
        return () => {
          if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.width = 640;
            canvas.height = 480;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.fillStyle = '#e8e8e8';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              const modulePx = 4;
              const margin = 18;
              const totalBox = size * modulePx + margin * 2;
              // Draw off-center near the top-left of the large frame so full-frame detection is exercised
              const originX = 36;
              const originY = 44;
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(originX, originY, totalBox, totalBox);
              ctx.fillStyle = '#000000';
              for (let r = 0; r < size; r++) {
                for (let c = 0; c < size; c++) {
                  if (bits[r * size + c]) {
                    ctx.fillRect(originX + margin + c * modulePx, originY + margin + r * modulePx, modulePx, modulePx);
                  }
                }
              }
            }
          }
          // Redraw periodically so HTMLVideoElement keeps producing decoded frames cleanly
          const redraw = () => {
            const ctx = canvas?.getContext('2d');
            if (ctx && canvas) {
              const alpha = (Date.now() % 200) < 100 ? '#ffffff' : '#fefefe';
              ctx.fillStyle = alpha;
              ctx.fillRect(0, 0, 2, 2);
            }
          };
          const iv = window.setInterval(redraw, 150);
          const stream = (canvas as HTMLCanvasElement & { captureStream: (fps?: number) => MediaStream }).captureStream(10);
          stream.getTracks().forEach((t) => {
            const origStop = t.stop.bind(t);
            t.stop = () => {
              window.clearInterval(iv);
              origStop();
            };
          });
          return stream;
        };
      })();

      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          enumerateDevices: async () => [{ kind: 'videoinput', deviceId: 'virtual-qr-cam', label: 'Virtual Gate Scanner', groupId: 'g1' }],
          getUserMedia: async () => fakeStream(),
        },
      });
    }, qrPayload);

    // 5. Navigate to /admin/attendance and verify auto-start + large scanner + 2-step QR Preview -> Cancel -> Confirm
    let commitCount = 0;
    page.on('request', (req) => {
      if (req.url().includes('/api/admin/attendance/commit') && req.method() === 'POST') {
        commitCount++;
      }
    });

    const firstPreviewPromise = page.waitForResponse(
      (r) => r.url().includes('/api/admin/attendance/preview') && r.request().method() === 'POST',
      { timeout: 15_000 },
    );
    const attRes = await gotoReady(page, '/admin/attendance');
    expect(attRes?.status()).toBe(200);
    expect(attRes?.headers()['permissions-policy'] ?? '').toContain('camera=(self)');
    await expect(page.locator('#main')).toBeVisible();
    await assertZeroHorizontalOverflow(page, '/admin/attendance');

    const videoStyle = await page.locator('video.att-video-feed').evaluate((el) => {
      const s = getComputedStyle(el);
      return { filter: s.filter, opacity: s.opacity, mixBlendMode: s.mixBlendMode };
    });
    expect(videoStyle.filter).toBe('none');
    expect(videoStyle.opacity).toBe('1');
    expect(videoStyle.mixBlendMode).toBe('normal');

    const compactStage = await page.locator('.att-video-stage').boundingBox();
    expect(compactStage).not.toBeNull();
    expect(compactStage!.height).toBeGreaterThanOrEqual(320);

    // Expect automatic QR decode to call /preview (NOT /commit) and open the Admin Confirmation Modal
    const firstPreviewResp = await firstPreviewPromise;
    expect(firstPreviewResp.status()).toBe(200);
    expect(commitCount).toBe(0);

    const confirmDialog = page.getByRole('dialog', { name: /Confirm employee attendance/i });
    await expect(confirmDialog).toBeVisible();
    await expect(confirmDialog).toContainText(createdEmp.employeeCode);
    await expect(confirmDialog).toContainText(employeeName);
    await expect(confirmDialog).toContainText(/CHECK-IN/i);

    // Cancel discards scan without saving anything to PostgreSQL
    await confirmDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(confirmDialog).toBeHidden();
    expect(commitCount).toBe(0);
    await expect(page.locator('tbody tr', { hasText: createdEmp.employeeCode })).toHaveCount(0);

    // After 4s cooldown, the camera scans again -> now Confirm & Mark Attendance
    const secondPreviewResp = await page.waitForResponse(
      (r) => r.url().includes('/api/admin/attendance/preview') && r.request().method() === 'POST',
      { timeout: 15_000 },
    );
    expect(secondPreviewResp.status()).toBe(200);
    await expect(confirmDialog).toBeVisible();

    const [qrCommitResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/admin/attendance/commit') && r.request().method() === 'POST'),
      confirmDialog.getByRole('button', { name: /Confirm & Mark Attendance/i }).click(),
    ]);
    expect(qrCommitResp.status()).toBe(200);
    await expect(confirmDialog).toBeHidden();
    await expect(page.locator('.att-scan-banner')).toContainText(/CHECK IN/i);
    await expect(page.locator('tbody tr', { hasText: createdEmp.employeeCode })).toBeVisible();

    // Pause camera cleanly before testing Expand Scanner and Manual Check-Out
    await page.getByRole('button', { name: /Pause Camera/i }).click();

    // 6. Verify Expand Scanner makes the camera frame even taller, then test searchable Manual Check-Out via Confirmation Modal
    await page.getByRole('button', { name: /Expand Scanner/i }).click();
    await expect(page.locator('.att-scanner-grid')).toHaveClass(/is-expanded/);
    const expandedStage = await page.locator('.att-video-stage').boundingBox();
    expect(Math.round(expandedStage!.height)).toBeGreaterThanOrEqual(Math.round(compactStage!.height));

    // Verify empty manual submit renders clean inline validation alert without network 500 or opening modal
    await page.getByRole('button', { name: /Review & Mark Attendance/i }).click();
    await expect(page.locator('.att-inline-error')).toBeVisible();
    await expect(confirmDialog).toBeHidden();

    await page.getByPlaceholder(/Search name, ZYN-EMP code, or department/i).fill(createdEmp.employeeCode);
    await page.getByLabel('Select employee').selectOption(createdEmp.id);
    await expect(page.getByPlaceholder('ZYN-EMP-001')).toHaveValue(createdEmp.employeeCode);
    await page.getByLabel('Manual action mode').selectOption('CHECK_OUT');
    await page.getByPlaceholder(/Door 2 verification/i).fill('Playwright scanner terminal check-out');

    const [manualPreviewResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/admin/attendance/preview') && r.request().method() === 'POST'),
      page.getByRole('button', { name: /Review & Mark Attendance/i }).click(),
    ]);
    expect(manualPreviewResp.status()).toBe(200);
    await expect(confirmDialog).toBeVisible();
    await expect(confirmDialog).toContainText(/CHECK-OUT/i);

    const [manualCommitResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/admin/attendance/commit') && r.request().method() === 'POST'),
      confirmDialog.getByRole('button', { name: /Confirm & Mark Attendance/i }).click(),
    ]);
    expect(manualCommitResp.status()).toBe(200);
    await expect(page.locator('.att-scan-banner')).toContainText(/CHECK OUT/i);
    await expect(page.locator('tbody tr', { hasText: createdEmp.employeeCode })).toContainText('CHECKED_OUT');

    tracker.assertNoErrors('admin employees and attendance E2E');
  });
});
