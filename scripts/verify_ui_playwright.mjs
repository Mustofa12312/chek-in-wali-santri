import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const BASE_URL = 'http://127.0.0.1:5173';

async function main() {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });

  const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const failedResponses = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 400) failedResponses.push(`${res.status()} ${res.url()}`);
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  console.log('1. Opening Login page...');
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Masuk ke Sistem');

  // Use quick demo Super Admin button
  await page.click('button:has-text("Super Admin")');
  await page.click('button:has-text("Masuk Sekarang")');
  await page.waitForURL('**/dashboard', { timeout: 15000 });
  await page.waitForSelector('text=Total Keluarga', { timeout: 15000 });
  console.log('   OK: Logged in as Super Admin and Dashboard KPI cards rendered.');

  const routesToCheck = [
    ['/families', 'Data Keluarga Wali Santri'],
    ['/guardians', 'Data Individu Wali Santri'],
    ['/students', 'Data Santri & Relasi Wali'],
    ['/imports', 'Import Data Excel / CSV'],
    ['/events', 'Manajemen Acara & Pos Registrasi'],
    ['/qr-management', 'Manajemen QR Code Keluarga'],
    ['/printing', 'Cetak ID Card & Undangan Resmi'],
    ['/scanner', 'Scanner & Check-in Wali Santri'],
    ['/attendance', 'Daftar Kehadiran Wali Santri'],
    ['/absent', 'Daftar Wali Belum Hadir'],
    ['/reports', 'Laporan & Ekspor Excel / PDF'],
    ['/users', 'Manajemen Pengguna & Penugasan Pos'],
    ['/audit-logs', 'Audit Log Aktivitas Sistem'],
    ['/settings', 'Pengaturan Sistem & Backup Data'],
  ];

  for (const [path, heading] of routesToCheck) {
    await page.goto(`${BASE_URL}${path}`, { waitUntil: 'networkidle' });
    await page.waitForSelector(`text=${heading}`, { timeout: 10000 });
    console.log(`   OK: ${path} -> "${heading}"`);
  }

  // Test QR modal preview on /qr-management (searching across 2,500+ families!)
  await page.goto(`${BASE_URL}/qr-management`, { waitUntil: 'networkidle' });
  await page.fill('input[placeholder*="Cari kode keluarga"]', 'Ahmad Fauzi');
  await page.waitForSelector('text=Keluarga Ahmad Fauzi');
  await page.click('button:has-text("Lihat QR") >> nth=0');
  await page.waitForSelector('img[alt="QR Keluarga"]', { timeout: 5000 });
  console.log('   OK: QR Code modal rendered QR image cleanly.');

  // Test Printing ID Card & Invitation toggle
  await page.goto(`${BASE_URL}/printing`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Kartu Identitas Keluarga Wali');
  await page.click('button:has-text("Undangan")');
  await page.waitForSelector('text=UNDANGAN RESMI WALI SANTRI');
  console.log('   OK: Both ID Card and Invitation print previews rendered.');

  // Test Dark Mode toggle
  await page.click('button[aria-label="Ubah tema"]');
  const hasDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  assert.equal(hasDark, true, 'Dark mode class should be applied to <html>');
  await page.click('button[aria-label="Ubah tema"]');
  console.log('   OK: Dark mode toggle works cleanly.');

  // Verify Operator RBAC redirect/denial on /users
  await page.click('button:has-text("Keluar")');
  await page.waitForURL('**/login', { timeout: 10000 });
  await page.click('button:has-text("Operator Pos")');
  await page.click('button:has-text("Masuk Sekarang")');
  await page.waitForURL('**/dashboard', { timeout: 15000 });
  await page.goto(`${BASE_URL}/users`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Akses Ditolak');
  console.log('   OK: Operator RBAC cleanly blocked from /users.');

  await browser.close();

  assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')} | URLs: ${failedResponses.join('; ')}`);
  console.log('\nALL 15 PAGES + QR PREVIEW + PRINTING + DARK MODE + RBAC VERIFIED IN CHROME WITH 0 ERRORS!');
}

main().catch((err) => {
  console.error('UI Verification FAILED:', err);
  process.exit(1);
});
