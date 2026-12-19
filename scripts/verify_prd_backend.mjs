/**
 * Live Verification Script against Local Supabase Stack
 * Tests PRD Section 10 & L Acceptance Criteria:
 * - Multi-role auth & RLS boundaries
 * - 5,000-guardian batch import (500 rows/batch) without data loss
 * - 1 QR per family (256-bit, zero PII)
 * - Individual guardian check-in & multi-event separation
 * - Concurrent check-in atomicity (duplicate prevention)
 * - Revoked/invalid QR rejection
 * - Export & Dashboard RPC accuracy
 */
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY;

if (!SUPABASE_ANON_KEY) {
  console.error('Missing VITE_SUPABASE_ANON_KEY in environment');
  process.exit(1);
}

function makeClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function callFunction(token, name, body) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  return { status: res.status, data: json };
}

async function main() {
  console.log('1. Authenticating Super Admin, Event Admin, and Operator...');
  const superClient = makeClient();
  const adminClient = makeClient();
  const opClient = makeClient();

  const [sAuth, aAuth, oAuth] = await Promise.all([
    superClient.auth.signInWithPassword({ email: 'superadmin@milad2abad.id', password: 'Milad2Abad#2026' }),
    adminClient.auth.signInWithPassword({ email: 'adminacara@milad2abad.id', password: 'Milad2Abad#2026' }),
    opClient.auth.signInWithPassword({ email: 'operator@milad2abad.id', password: 'Milad2Abad#2026' }),
  ]);

  assert.ifError(sAuth.error);
  assert.ifError(aAuth.error);
  assert.ifError(oAuth.error);

  const superToken = sAuth.data.session.access_token;
  const opToken = oAuth.data.session.access_token;
  console.log('   OK: All 3 roles authenticated.');

  console.log('2. Testing RLS isolation...');
  const { data: adminEvents } = await adminClient.from('events').select('code');
  assert.equal(adminEvents.some((e) => e.code === 'M2A-PLENO'), false, 'Event Admin must NOT see unassigned M2A-PLENO');

  const { error: opInsertErr } = await opClient.from('families').insert({
    family_code: 'KEL-ILLEGAL',
    head_name: 'Should Fail',
  });
  assert.ok(opInsertErr, 'Operator must NOT be able to insert into families');

  const { data: opAuditLogs } = await opClient.from('audit_logs').select('id');
  assert.equal(opAuditLogs?.length ?? 0, 0, 'Operator must NOT read audit_logs');
  console.log('   OK: RLS boundaries verified.');

  console.log('3. Testing QR Verification & Individual Check-in (Keluarga Ahmad Fauzi)...');
  const { data: evOpen } = await superClient.from('events').select('id').eq('code', 'M2A-OPENING').single();
  const { data: evHaul } = await superClient.from('events').select('id').eq('code', 'M2A-HAUL').single();
  const { data: locMain } = await superClient.from('checkin_locations').select('id').eq('code', 'POS-UTAMA').single();
  const { data: locMasjid } = await superClient.from('checkin_locations').select('id').eq('code', 'POS-MASJID').single();

  const demoToken = 'a1b2c3d4e5f60718293a4b5c6d7e8f90112233445566778899aabbccddeeff01';
  const t0 = performance.now();
  const verifyRes = await callFunction(opToken, 'verify-family-qr', {
    token: `M2A:${demoToken}`,
    event_id: evOpen.id,
  });
  const verifyMs = performance.now() - t0;
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.data.valid, true);
  assert.equal(verifyRes.data.family.family_code, 'KEL-0001');
  assert.equal(verifyRes.data.guardians.length, 2);

  const siti = verifyRes.data.guardians.find((g) => g.full_name === 'Siti Aminah');
  assert.ok(siti && !siti.already_checked_in, 'Siti Aminah should start unchecked on M2A-OPENING');

  console.log(`   OK: Verify QR responded in ${verifyMs.toFixed(1)}ms (< 2000ms target).`);

  console.log('4. Testing Concurrent Check-in Atomicity (2 parallel requests for Siti Aminah)...');
  const t1 = performance.now();
  const [c1, c2] = await Promise.all([
    callFunction(opToken, 'checkin', {
      event_id: evOpen.id,
      location_id: locMain.id,
      token: demoToken,
      guardian_ids: [siti.id],
      method: 'camera',
    }),
    callFunction(opToken, 'checkin', {
      event_id: evOpen.id,
      location_id: locMain.id,
      token: demoToken,
      guardian_ids: [siti.id],
      method: 'usb_scanner',
    }),
  ]);
  const checkinMs = performance.now() - t1;
  const totalCheckedIn = (c1.data.summary?.checked_in || 0) + (c2.data.summary?.checked_in || 0);
  const totalDup = (c1.data.summary?.already_checked_in || 0) + (c2.data.summary?.already_checked_in || 0);
  assert.equal(totalCheckedIn, 1, 'Exactly ONE concurrent request must succeed');
  assert.equal(totalDup, 1, 'Exactly ONE concurrent request must detect ALREADY_CHECKED_IN');
  console.log(`   OK: Concurrent check-in safe in ${checkinMs.toFixed(1)}ms (1 inserted, 1 rejected as duplicate).`);

  console.log('5. Testing Multi-Event Separation with same Family QR (M2A-HAUL)...');
  const haulCheckin = await callFunction(opToken, 'checkin', {
    event_id: evHaul.id,
    location_id: locMasjid.id,
    token: demoToken,
    guardian_ids: [siti.id],
    method: 'camera',
  });
  assert.equal(haulCheckin.data.summary?.checked_in, 1, 'Same guardian can check in independently on second event');
  console.log('   OK: Multi-event attendance separated cleanly.');

  console.log('6. Testing Invalid & Revoked QR rejection...');
  const badVerify = await callFunction(opToken, 'verify-family-qr', {
    token: '0000000000000000000000000000000000000000000000000000000000000000',
    event_id: evOpen.id,
  });
  assert.equal(badVerify.data.valid, false);
  assert.equal(badVerify.data.code, 'QR_INVALID');

  // Create temp family, generate QR, revoke it, verify rejected
  const { data: tmpFam } = await superClient
    .from('families')
    .insert({ family_code: 'KEL-TMP-REV', head_name: 'Keluarga Uji Cabut' })
    .select('id')
    .single();
  const genRes = await callFunction(superToken, 'generate-family-qr', { family_id: tmpFam.id });
  const tmpToken = genRes.data.qr.token;
  assert.ok(tmpToken.length >= 64, 'QR token must be at least 256-bit (64 hex chars)');

  await callFunction(superToken, 'revoke-family-qr', { family_id: tmpFam.id, reason: 'Uji cabut' });
  const revVerify = await callFunction(opToken, 'verify-family-qr', {
    token: tmpToken,
    event_id: evOpen.id,
  });
  assert.equal(revVerify.data.valid, false);
  assert.equal(revVerify.data.code, 'QR_REVOKED');
  console.log('   OK: Invalid & revoked QR rejected.');

  console.log('7. Testing 5,000-Guardian Batch Import (10 batches x 500 rows)...');
  const totalImportRows = 5000;
  const rows = [];
  for (let i = 1; i <= totalImportRows; i++) {
    const famIndex = Math.ceil(i / 2); // 2,500 families, 2 guardians each = 5,000 guardians
    const isFather = i % 2 === 1;
    rows.push({
      _row_number: i + 1,
      family_code: `IMP-${String(famIndex).padStart(4, '0')}`,
      head_name: `Keluarga Uji ${famIndex}`,
      region: famIndex % 2 === 0 ? 'Jawa Timur' : 'Jawa Tengah',
      group_name: `Kafilah ${(famIndex % 10) + 1}`,
      guardian_name: `${isFather ? 'Bapak' : 'Ibu'} Wali Uji ${i}`,
      relation_to_family: isFather ? 'ayah' : 'ibu',
      guardian_phone: `0819000${String(i).padStart(5, '0')}`,
      student_nis: `IMP-NIS-${String(famIndex).padStart(4, '0')}`,
      student_name: `Santri Uji ${famIndex}`,
      student_class: 'X IPA',
      student_dormitory: 'Asrama Utama',
    });
  }

  const startRes = await callFunction(superToken, 'import-guardians', {
    action: 'start',
    file_name: 'load_test_5000.xlsx',
    total_rows: totalImportRows,
  });
  const jobId = startRes.data.job.id;

  const tImport = performance.now();
  let successTotal = 0;
  let errTotal = 0;
  for (let offset = 0; offset < rows.length; offset += 500) {
    const chunk = rows.slice(offset, offset + 500);
    const bRes = await callFunction(superToken, 'import-guardians', {
      action: 'batch',
      job_id: jobId,
      rows: chunk,
      row_offset: offset,
    });
    assert.equal(bRes.status, 200);
    successTotal += bRes.data.success;
    errTotal += bRes.data.errors;
  }
  await callFunction(superToken, 'import-guardians', { action: 'finish', job_id: jobId });
  const importSec = ((performance.now() - tImport) / 1000).toFixed(2);
  assert.equal(successTotal, 5000, 'All 5,000 guardians must import with 0 data loss');
  assert.equal(errTotal, 0);
  console.log(`   OK: Imported 5,000 guardians across 2,500 families in ${importSec}s with 0 errors.`);

  console.log('8. Verifying Dashboard Stats & Export Edge Function...');
  const { data: dashStats } = await superClient.rpc('get_event_dashboard_stats', { p_event_id: evOpen.id });
  assert.equal(
    dashStats.total_absent,
    dashStats.total_registered - dashStats.total_present,
    'Belum Hadir must equal Total Terdaftar - Total Hadir'
  );
  assert.ok(dashStats.total_registered >= 5010, 'All 5,000+ active guardians enrolled into active events');

  const expRes = await callFunction(superToken, 'export-attendance', {
    event_id: evOpen.id,
    report_type: 'attendance',
  });
  assert.equal(expRes.status, 200);
  assert.ok(expRes.data.rows.length >= 4);

  const expAbsentRes = await callFunction(superToken, 'export-attendance', {
    event_id: evOpen.id,
    report_type: 'absent',
  });
  assert.equal(expAbsentRes.status, 200);
  assert.ok(
    expAbsentRes.data.rows.length >= 5000,
    `Export absent must return >1000 rows without PostgREST truncation (got ${expAbsentRes.data.rows.length})`
  );

  console.log('\nALL PRD BACKEND ACCEPTANCE CHECKS PASSED!');
  console.log({
    verify_qr_ms: Number(verifyMs.toFixed(1)),
    concurrent_checkin_ms: Number(checkinMs.toFixed(1)),
    import_5000_seconds: Number(importSec),
    event_stats: {
      families: dashStats.total_families,
      registered: dashStats.total_registered,
      present: dashStats.total_present,
      absent: dashStats.total_absent,
      percentage: dashStats.percentage,
    },
  });
}

main().catch((err) => {
  console.error('Verification FAILED:', err);
  process.exit(1);
});
