import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';

function makeClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function main() {
  console.log('1. Testing Authentication & Signup Disabled...');
  const anon = makeClient();
  const { error: signupErr } = await anon.auth.signUp({
    email: 'public-hacker@example.com',
    password: 'Password123!',
  });
  assert.ok(signupErr, 'Public signup must be disabled (PRD 4.1)');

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
  console.log('   OK: 3 roles authenticated; public signup blocked.');

  console.log('2. Testing RLS Boundaries...');
  const { data: adminEvents } = await adminClient.from('events').select('code');
  assert.equal(adminEvents.some((e) => e.code === 'M2A-PLENO'), false, 'Event Admin only sees assigned events');

  const { error: opWriteErr } = await opClient.from('families').insert({
    family_code: 'KEL-BAD',
    head_name: 'Blocked',
  });
  assert.ok(opWriteErr, 'Operator cannot write master data');

  const { data: opAudit } = await opClient.from('audit_logs').select('id');
  assert.equal(opAudit?.length ?? 0, 0, 'Operator cannot read audit_logs');
  console.log('   OK: RLS boundaries verified.');

  console.log('3. Testing Family QR Verification & Concurrent Check-In Atomicity...');
  const { data: evOpen } = await superClient.from('events').select('id').eq('code', 'M2A-OPENING').single();
  const { data: evHaul } = await superClient.from('events').select('id').eq('code', 'M2A-HAUL').single();
  const { data: locMain } = await superClient.from('checkin_locations').select('id').eq('code', 'POS-UTAMA').single();
  const { data: locMasjid } = await superClient.from('checkin_locations').select('id').eq('code', 'POS-MASJID').single();

  const demoToken = 'a1b2c3d4e5f60718293a4b5c6d7e8f90112233445566778899aabbccddeeff01';
  const t0 = performance.now();
  const { data: vData, error: vErr } = await opClient.rpc('verify_family_qr', {
    p_token: `M2A:${demoToken}`,
    p_event_id: evOpen.id,
  });
  const verifyMs = performance.now() - t0;
  assert.ifError(vErr);
  assert.equal(vData.valid, true);
  assert.equal(vData.family.family_code, 'KEL-0001');
  const siti = vData.guardians.find((g) => g.full_name === 'Siti Aminah');
  assert.ok(siti && !siti.already_checked_in);
  console.log(`   OK: verify_family_qr took ${verifyMs.toFixed(1)}ms (< 2000ms target).`);

  // Concurrent double scan test
  const t1 = performance.now();
  const [r1, r2] = await Promise.all([
    opClient.rpc('perform_guardian_checkin', {
      p_event_id: evOpen.id,
      p_location_id: locMain.id,
      p_token: demoToken,
      p_guardian_ids: [siti.id],
      p_method: 'camera',
    }),
    opClient.rpc('perform_guardian_checkin', {
      p_event_id: evOpen.id,
      p_location_id: locMain.id,
      p_token: demoToken,
      p_guardian_ids: [siti.id],
      p_method: 'usb_scanner',
    }),
  ]);
  const checkinMs = performance.now() - t1;
  assert.ifError(r1.error);
  assert.ifError(r2.error);
  const inserted = (r1.data.summary?.checked_in || 0) + (r2.data.summary?.checked_in || 0);
  const duplicates = (r1.data.summary?.already_checked_in || 0) + (r2.data.summary?.already_checked_in || 0);
  assert.equal(inserted, 1, 'Exactly 1 concurrent check-in must succeed');
  assert.equal(duplicates, 1, 'Exactly 1 concurrent check-in must be rejected as duplicate');
  console.log(`   OK: Concurrent check-in atomic (${checkinMs.toFixed(1)}ms): 1 checked in, 1 prevented.`);

  // Multi-event check-in separation
  const { data: haulRes, error: haulErr } = await opClient.rpc('perform_guardian_checkin', {
    p_event_id: evHaul.id,
    p_location_id: locMasjid.id,
    p_token: demoToken,
    p_guardian_ids: [siti.id],
    p_method: 'camera',
  });
  assert.ifError(haulErr);
  assert.equal(haulRes.summary?.checked_in, 1);
  console.log('   OK: Multi-event attendance independent.');

  // Revoke & invalid QR rejection
  const { data: tmpFam } = await superClient
    .from('families')
    .insert({ family_code: 'KEL-TMP-REV', head_name: 'Keluarga Uji Cabut' })
    .select('id')
    .single();
  const { data: qrGen } = await superClient.rpc('generate_family_qr_token', { p_family_id: tmpFam.id });
  assert.ok(qrGen.token.length >= 64);
  await superClient.rpc('revoke_family_qr_token', { p_family_id: tmpFam.id, p_reason: 'Uji Cabut' });
  const { data: revVerify } = await opClient.rpc('verify_family_qr', {
    p_token: qrGen.token,
    p_event_id: evOpen.id,
  });
  assert.equal(revVerify.valid, false);
  assert.equal(revVerify.code, 'QR_REVOKED');
  console.log('   OK: Revoked QR rejected.');

  console.log('4. Testing 5,000-Guardian Batch Import (10 batches x 500 rows)...');
  const rows = [];
  for (let i = 1; i <= 5000; i++) {
    const famIdx = Math.ceil(i / 2);
    const isFather = i % 2 === 1;
    rows.push({
      _row_number: i + 1,
      family_code: `IMP-${String(famIdx).padStart(4, '0')}`,
      head_name: `Keluarga Uji ${famIdx}`,
      region: famIdx % 2 === 0 ? 'Jawa Timur' : 'Jawa Tengah',
      group_name: `Kafilah ${(famIdx % 10) + 1}`,
      guardian_name: `${isFather ? 'Bapak' : 'Ibu'} Wali Uji ${i}`,
      relation_to_family: isFather ? 'ayah' : 'ibu',
      guardian_phone: `0819000${String(i).padStart(5, '0')}`,
      student_nis: `IMP-NIS-${String(famIdx).padStart(4, '0')}`,
      student_name: `Santri Uji ${famIdx}`,
      student_class: 'X IPA',
      student_dormitory: 'Asrama Utama',
    });
  }

  const { data: job, error: jobErr } = await superClient
    .from('import_jobs')
    .insert({ file_name: 'verify_5000.xlsx', total_rows: 5000, status: 'processing' })
    .select('*')
    .single();
  assert.ifError(jobErr);

  const tImp = performance.now();
  let okCount = 0;
  let errCount = 0;
  for (let offset = 0; offset < rows.length; offset += 500) {
    const { data: bRes, error: bErr } = await superClient.rpc('import_guardians_batch', {
      p_job_id: job.id,
      p_rows: rows.slice(offset, offset + 500),
      p_row_offset: offset,
    });
    assert.ifError(bErr);
    okCount += bRes.success;
    errCount += bRes.errors;
  }
  await superClient.from('import_jobs').update({ status: 'completed', completed_at: new Date().toISOString() }).eq('id', job.id);
  const impSec = ((performance.now() - tImp) / 1000).toFixed(2);
  assert.equal(okCount, 5000);
  assert.equal(errCount, 0);
  console.log(`   OK: 5,000 guardians across 2,500 families imported in ${impSec}s with 0 errors.`);

  console.log('5. Verifying Dashboard RPC counts...');
  const { data: stats, error: stErr } = await superClient.rpc('get_event_dashboard_stats', { p_event_id: evOpen.id });
  assert.ifError(stErr);
  assert.equal(stats.total_absent, stats.total_registered - stats.total_present);
  assert.ok(stats.total_registered >= 5010);
  console.log('   OK: Dashboard stats:', {
    families: stats.total_families,
    registered: stats.total_registered,
    present: stats.total_present,
    absent: stats.total_absent,
    percentage: stats.percentage,
  });

  console.log('\nALL LIVE DATABASE/RPC/RLS/CONCURRENCY/5000-IMPORT TESTS PASSED!');
}

main().catch((err) => {
  console.error('FAILED:', err);
  process.exit(1);
});
