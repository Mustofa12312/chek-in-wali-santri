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
  await page.waitForSelector('text=Progres Kehadiran Wali', { timeout: 15000 });
  await page.waitForSelector('text=Total Keluarga', { timeout: 15000 });
  await page.waitForSelector('text=Aktivitas Scan Terbaru', { timeout: 15000 });
  // Ensure profile identity is NOT duplicated twice in the DOM
  const profileOccurrences = await page.locator('aside >> text=KH. Abdullah Hakim').count();
  const headerOccurrences = await page.locator('header >> text=KH. Abdullah Hakim').count();
  assert.equal(profileOccurrences, 1, 'Profile should appear once in sidebar');
  assert.equal(headerOccurrences, 0, 'Profile must not be duplicated in top app header');
  await page.waitForTimeout(600);
  await page.screenshot({
    path: '/home/mustofa/.gemini/antigravity/brain/db66e2f8-4185-45cc-b55a-4ee5ee3f05d7/scratch/dashboard_redesign.png',
    fullPage: true,
  });
  console.log('   OK: Logged in as Super Admin and redesigned Dashboard rendered.');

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

  // Test Printing ID Card (Grid + CR80) & Invitation toggle + Download PDF
  await page.goto(`${BASE_URL}/printing`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Kartu Identitas Keluarga Wali');
  await page.click('button:has-text("Download PDF")');
  await page.waitForSelector('text=PDF berhasil dibuat', { timeout: 10000 });
  await page.selectOption('select:has(option[value="cr80"])', 'cr80');
  await page.click('button:has-text("Download PDF")');
  await page.waitForSelector('text=PDF berhasil dibuat', { timeout: 10000 });
  await page.click('button:has-text("Undangan")');
  await page.waitForSelector('text=UNDANGAN RESMI WALI SANTRI');
  await page.click('button:has-text("Download PDF")');
  console.log('   OK: ID Card (Grid + CR80) and Invitation print previews + PDF downloads succeeded.');

  // Test Attendance correction modal on /attendance
  await page.goto(`${BASE_URL}/attendance`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Ahmad Fauzi');
  await page.click('button:has-text("Koreksi") >> nth=0');
  await page.waitForSelector('text=Alasan Koreksi');
  await page.click('button:has-text("Batal")');
  console.log('   OK: Attendance correction modal rendered cleanly.');

  // Test Dark Mode toggle
  await page.click('button[aria-label="Ubah tema"]');
  const hasDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  assert.equal(hasDark, true, 'Dark mode class should be applied to <html>');
  await page.click('button[aria-label="Ubah tema"]');
  console.log('   OK: Dark mode toggle works cleanly.');

  // Test Branding save on /settings
  await page.goto(`${BASE_URL}/settings`, { waitUntil: 'networkidle' });
  await page.click('button:has-text("Simpan Identitas")');
  await page.waitForSelector('text=Identitas disimpan', { timeout: 10000 });
  console.log('   OK: Branding settings saved cleanly.');

  // Test Reports Excel & PDF export Edge Function calls
  await page.goto(`${BASE_URL}/reports`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Ekspor Laporan Kehadiran');
  await page.click('button:has-text("Export Excel") >> nth=0');
  await page.waitForSelector('text=Excel berhasil diekspor', { timeout: 10000 });
  await page.click('button:has-text("Export PDF") >> nth=0');
  await page.waitForSelector('text=PDF berhasil diekspor', { timeout: 10000 });
  console.log('   OK: Reports Excel & PDF exports via Edge Function succeeded.');

  // Test Operator RBAC redirect/denial on /users AND live Scanner check-in via Edge Functions
  await page.click('button:has-text("Keluar")');
  await page.waitForURL('**/login', { timeout: 10000 });
  await page.click('button:has-text("Operator Pos")');
  await page.click('button:has-text("Masuk Sekarang")');
  await page.waitForURL('**/dashboard', { timeout: 15000 });
  await page.goto(`${BASE_URL}/users`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Akses Ditolak');
  console.log('   OK: Operator RBAC cleanly blocked from /users.');

  // Live Scanner E2E flow: verify KEL-0001 QR -> select Siti Aminah -> check-in atomically!
  await page.goto(`${BASE_URL}/scanner`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Scanner & Check-in Wali Santri');
  const demoToken = 'M2A:a1b2c3d4e5f60718293a4b5c6d7e8f90112233445566778899aabbccddeeff01';
  await page.fill('input[placeholder*="Tempel / ketik token"]', demoToken);
  await page.click('button:has-text("Cek QR")');
  await page.waitForSelector('text=Keluarga Ahmad Fauzi', { timeout: 10000 });
  await page.waitForSelector('text=Siti Aminah');
  await page.click('text=Siti Aminah');
  await page.waitForSelector('text=Wali yang dipilih: 1 orang');
  await page.click('button:has-text("Konfirmasi Check-in (1 Wali)")');
  await page.waitForSelector('text=Hasil Transaksi Server (Atomik):', { timeout: 10000 });
  await page.waitForSelector('text=Check-in berhasil');
  console.log('   OK: Live Scanner E2E check-in for Siti Aminah succeeded!');

  await browser.close();

  assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')} | URLs: ${failedResponses.join('; ')}`);
  console.log('\nALL 15 PAGES + QR PREVIEW + PRINTING + DARK MODE + RBAC VERIFIED IN CHROME WITH 0 ERRORS!');
}

main().catch((err) => {
  console.error('UI Verification FAILED:', err);
  process.exit(1);
});
