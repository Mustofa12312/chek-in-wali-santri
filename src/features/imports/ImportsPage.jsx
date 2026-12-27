import { useEffect, useState, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  FileSpreadsheet,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Play,
  Eye,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { functionsApi } from '@/lib/axios';
import { Modal } from '@/components/ui/Modal';
import { Pagination } from '@/components/ui/Pagination';
import { toast } from '@/stores/toastStore';
import { formatDateTimeWIB, formatNumber } from '@/utils/formatters';
import { fetchAllPages } from '@/utils/supabasePagination';

const BATCH_SIZE = 500;
const ERROR_PAGE_SIZE = 50;

const TEMPLATE_SAMPLE = [
  {
    kode_keluarga: 'KEL-1001',
    nama_keluarga: 'Keluarga Ust. Harun Al-Rasyid',
    wilayah: 'Jawa Timur',
    kelompok: 'Kafilah Jombang',
    alamat: 'Jl. KH. Hasyim Asyari No. 10',
    telepon_keluarga: '081234000111',
    nama_wali: 'Ust. Harun Al-Rasyid',
    hubungan_wali: 'ayah',
    telepon_wali: '081234000111',
    nik_wali: '3517010101780001',
    jk_wali: 'L',
    nis_santri: '2026101',
    nama_santri: 'Bilal Al-Rasyid',
    kelas_santri: 'XI IPA 1',
    asrama_santri: 'Asrama Al-Ghazali',
    jk_santri: 'L',
  },
  {
    kode_keluarga: 'KEL-1001',
    nama_keluarga: 'Keluarga Ust. Harun Al-Rasyid',
    wilayah: 'Jawa Timur',
    kelompok: 'Kafilah Jombang',
    alamat: 'Jl. KH. Hasyim Asyari No. 10',
    telepon_keluarga: '081234000111',
    nama_wali: 'Hj. Mariam Zahra',
    hubungan_wali: 'ibu',
    telepon_wali: '081234000112',
    nik_wali: '3517010202800002',
    jk_wali: 'P',
    nis_santri: '2026101',
    nama_santri: 'Bilal Al-Rasyid',
    kelas_santri: 'XI IPA 1',
    asrama_santri: 'Asrama Al-Ghazali',
    jk_santri: 'L',
  },
];

function normalizeRow(raw, idx) {
  const get = (...keys) => {
    for (const k of keys) {
      if (raw[k] !== undefined && raw[k] !== null && String(raw[k]).trim() !== '') {
        return String(raw[k]).trim();
      }
    }
    return '';
  };

  return {
    _row_number: idx + 2, // +2 accounting for header row in Excel
    family_code: get('kode_keluarga', 'family_code', 'Kode Keluarga'),
    head_name: get('nama_keluarga', 'head_name', 'Nama Keluarga'),
    region: get('wilayah', 'region', 'Wilayah'),
    group_name: get('kelompok', 'group_name', 'Kelompok'),
    address: get('alamat', 'address', 'Alamat'),
    family_phone: get('telepon_keluarga', 'family_phone'),
    guardian_name: get('nama_wali', 'guardian_name', 'Nama Wali'),
    relation_to_family: get('hubungan_wali', 'relation_to_family', 'Hubungan') || 'wali',
    guardian_phone: get('telepon_wali', 'guardian_phone', 'Telepon Wali'),
    identity_number: get('nik_wali', 'identity_number', 'NIK'),
    guardian_gender: get('jk_wali', 'guardian_gender'),
    student_nis: get('nis_santri', 'student_nis', 'NIS'),
    student_name: get('nama_santri', 'student_name', 'Nama Santri'),
    student_class: get('kelas_santri', 'student_class', 'Kelas'),
    student_dormitory: get('asrama_santri', 'student_dormitory', 'Asrama'),
    student_gender: get('jk_santri', 'student_gender'),
  };
}

export function ImportsPage() {
  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState([]);
  const [clientIssues, setClientIssues] = useState([]);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, success: 0, errors: 0 });
  const [jobs, setJobs] = useState([]);
  const [selectedJobErrors, setSelectedJobErrors] = useState(null);
  const [errorPage, setErrorPage] = useState(1);

  const loadJobs = useCallback(async () => {
    const data = await fetchAllPages(() =>
      supabase
        .from('import_jobs')
        .select('*, profiles:created_by(full_name)')
        .order('created_at', { ascending: false })
    ).catch(() => []);
    setJobs(data || []);
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const downloadTemplate = () => {
    const ws = XLSX.utils.json_to_sheet(TEMPLATE_SAMPLE);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_Wali_Santri');
    XLSX.writeFile(wb, 'Template_Import_Milad_2_Abad.xlsx');
    toast.success('Template diunduh', 'Template_Import_Milad_2_Abad.xlsx');
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setClientIssues([]);

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheetName = wb.SheetNames[0];
      const sheet = wb.Sheets[sheetName];
      const rawJson = XLSX.utils.sheet_to_json(sheet, { defval: '' });

      const normalized = rawJson.map((r, i) => normalizeRow(r, i));
      const issues = [];
      normalized.forEach((row) => {
        if (!row.family_code) {
          issues.push({ row: row._row_number, col: 'kode_keluarga', msg: 'Kode keluarga kosong' });
        }
        if (!row.guardian_name) {
          issues.push({ row: row._row_number, col: 'nama_wali', msg: 'Nama wali kosong' });
        }
        if (!['ayah', 'ibu', 'wali', 'saudara'].includes(row.relation_to_family.toLowerCase())) {
          issues.push({
            row: row._row_number,
            col: 'hubungan_wali',
            msg: `Hubungan "${row.relation_to_family}" harus ayah/ibu/wali/saudara`,
          });
        }
      });

      setParsedRows(normalized);
      setClientIssues(issues);
      toast.info('File dibaca', `${formatNumber(normalized.length)} baris siap ditinjau.`);
    } catch (err) {
      toast.error('Gagal membaca file', err.message);
    }
  };

  const runBatchImport = async () => {
    if (parsedRows.length === 0) return;
    setImporting(true);
    setProgress({ current: 0, total: parsedRows.length, success: 0, errors: 0 });

    try {
      let useDirectRpc = false;
      let job;

      try {
        const { data: startRes } = await functionsApi.post('/import-guardians', {
          action: 'start',
          file_name: fileName,
          total_rows: parsedRows.length,
        });
        job = startRes.job;
      } catch (edgeErr) {
        if (edgeErr?.status === 404 || edgeErr?.isNetworkError) {
          useDirectRpc = true;
          const { data: authData } = await supabase.auth.getUser();
          const { data: createdJob, error: jobErr } = await supabase
            .from('import_jobs')
            .insert({
              file_name: fileName || 'import.xlsx',
              total_rows: parsedRows.length,
              status: 'processing',
              created_by: authData?.user?.id || null,
              started_at: new Date().toISOString(),
            })
            .select('*')
            .single();
          if (jobErr) throw jobErr;
          job = createdJob;
        } else {
          throw edgeErr;
        }
      }

      const jobId = job.id;
      let totalSuccess = 0;
      let totalError = 0;

      for (let offset = 0; offset < parsedRows.length; offset += BATCH_SIZE) {
        const chunk = parsedRows.slice(offset, offset + BATCH_SIZE);
        let batchRes;
        if (useDirectRpc) {
          const { data: rpcData, error: rpcErr } = await supabase.rpc('import_guardians_batch', {
            p_job_id: jobId,
            p_rows: chunk,
            p_row_offset: offset,
          });
          if (rpcErr) throw rpcErr;
          batchRes = rpcData;
        } else {
          const res = await functionsApi.post('/import-guardians', {
            action: 'batch',
            job_id: jobId,
            rows: chunk,
            row_offset: offset,
          });
          batchRes = res.data;
        }

        totalSuccess += Number(batchRes?.success || 0);
        totalError += Number(batchRes?.errors || 0);
        setProgress({
          current: Math.min(offset + chunk.length, parsedRows.length),
          total: parsedRows.length,
          success: totalSuccess,
          errors: totalError,
        });
      }

      if (useDirectRpc) {
        const { data: finishedJob, error: finErr } = await supabase
          .from('import_jobs')
          .update({
            status: 'completed',
            completed_at: new Date().toISOString(),
          })
          .eq('id', jobId)
          .select('*')
          .single();
        if (finErr) throw finErr;
        await supabase.rpc('write_audit_log', {
          p_action: 'IMPORT_GUARDIANS',
          p_entity_type: 'import_jobs',
          p_entity_id: jobId,
          p_summary: `Import ${finishedJob.file_name}: ${finishedJob.success_rows} berhasil, ${finishedJob.error_rows} gagal`,
          p_metadata: finishedJob,
        });
      } else {
        await functionsApi.post('/import-guardians', {
          action: 'finish',
          job_id: jobId,
        });
      }

      toast.success(
        'Import selesai',
        `${formatNumber(totalSuccess)} baris berhasil, ${formatNumber(totalError)} baris gagal.`
      );
      setParsedRows([]);
      setFileName('');
      loadJobs();
    } catch (err) {
      toast.error('Proses import gagal', err.message);
    } finally {
      setImporting(false);
    }
  };

  const inspectErrors = async (job) => {
    try {
      const data = await fetchAllPages(() =>
        supabase
          .from('import_errors')
          .select('*')
          .eq('import_job_id', job.id)
          .order('row_number', { ascending: true })
      );
      setErrorPage(1);
      setSelectedJobErrors({ job, errors: data });
    } catch (error) {
      toast.error('Gagal memuat log error', error.message);
    }
  };

  const downloadImportErrorsExcel = () => {
    if (!selectedJobErrors?.errors?.length) return;
    const rows = selectedJobErrors.errors.map((e) => ({
      Baris: e.row_number,
      Kolom: e.column_name,
      Pesan_Kesalahan: e.error_message,
      Kode_Keluarga: e.raw_data?.family_code || '',
      Nama_Wali: e.raw_data?.guardian_name || '',
      Hubungan: e.raw_data?.relation_to_family || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Error_Import');
    XLSX.writeFile(wb, `Error_${selectedJobErrors.job.file_name || 'import'}.xlsx`);
    toast.success('File error diunduh', `${rows.length} baris kesalahan.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Import Data Excel / CSV (Batch 500 Baris)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Mendukung import massal 5.000+ wali santri beserta keluarga, relasi santri, dan pembuatan QR keluarga otomatis.
          </p>
        </div>
        <button
          onClick={downloadTemplate}
          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
        >
          <Download className="h-4 w-4" />
          Unduh Template Excel (.xlsx)
        </button>
      </div>

      {/* Upload Dropzone */}
      <div className="rounded-2xl border-2 border-dashed border-emerald-300 bg-white p-8 text-center dark:border-emerald-800 dark:bg-slate-900">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
          <FileSpreadsheet className="h-6 w-6" />
        </div>
        <p className="text-sm font-bold text-slate-900 dark:text-white">
          Pilih File Excel (.xlsx, .xls) atau CSV
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Sistem akan memvalidasi format, menampilkan preview, dan memproses secara bertahap per 500 baris.
        </p>
        <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-900">
          <Upload className="h-4 w-4" />
          <span>{fileName ? `Ganti File (${fileName})` : 'Pilih File Data'}</span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>
      </div>

      {/* Preview & Progress */}
      {parsedRows.length > 0 && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Preview Import: {fileName}
              </h3>
              <p className="text-xs text-slate-500">
                Total {formatNumber(parsedRows.length)} baris terbaca ·{' '}
                {clientIssues.length > 0 ? (
                  <span className="font-semibold text-amber-600">
                    {clientIssues.length} peringatan validasi awal (baris bermasalah akan dicatat di log error)
                  </span>
                ) : (
                  <span className="font-semibold text-emerald-700">Validasi awal bersih</span>
                )}
              </p>
            </div>
            <button
              onClick={runBatchImport}
              disabled={importing}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {importing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Memproses ({formatNumber(progress.current)}/{formatNumber(progress.total)})
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  Konfirmasi & Jalankan Import
                </>
              )}
            </button>
          </div>

          {importing && (
            <div className="space-y-1.5">
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{
                    width: `${progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0}%`,
                  }}
                />
              </div>
              <p className="text-[11px] text-slate-500">
                Berhasil: {formatNumber(progress.success)} · Gagal: {formatNumber(progress.errors)}
              </p>
            </div>
          )}

          <div className="max-h-72 overflow-auto rounded-xl border border-slate-100 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase dark:bg-slate-950">
                <tr>
                  <th className="px-3 py-2">Baris</th>
                  <th className="px-3 py-2">Kode Keluarga</th>
                  <th className="px-3 py-2">Nama Keluarga</th>
                  <th className="px-3 py-2">Nama Wali</th>
                  <th className="px-3 py-2">Hubungan</th>
                  <th className="px-3 py-2">NIS & Santri</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {parsedRows.slice(0, 50).map((r) => (
                  <tr key={r._row_number}>
                    <td className="px-3 py-2 font-mono text-slate-400">{r._row_number}</td>
                    <td className="px-3 py-2 font-mono font-semibold">{r.family_code || '-'}</td>
                    <td className="px-3 py-2">{r.head_name || '-'}</td>
                    <td className="px-3 py-2 font-semibold">{r.guardian_name || '-'}</td>
                    <td className="px-3 py-2">{r.relation_to_family}</td>
                    <td className="px-3 py-2">
                      {r.student_nis ? `${r.student_nis} — ${r.student_name}` : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {parsedRows.length > 50 && (
            <p className="text-[11px] text-slate-400">
              Menampilkan 50 baris pertama dari {formatNumber(parsedRows.length)} baris.
            </p>
          )}
        </div>
      )}

      {/* Import History */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Riwayat Import Data</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-bold text-slate-500 uppercase dark:bg-slate-950/60">
              <tr>
                <th className="px-4 py-3">Waktu</th>
                <th className="px-4 py-3">Nama File</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Berhasil</th>
                <th className="px-4 py-3">Error</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {jobs.map((j) => (
                <tr key={j.id}>
                  <td className="px-4 py-3 text-slate-500">{formatDateTimeWIB(j.created_at)}</td>
                  <td className="px-4 py-3 font-semibold">{j.file_name}</td>
                  <td className="px-4 py-3">{formatNumber(j.total_rows)}</td>
                  <td className="px-4 py-3 font-semibold text-emerald-700">
                    {formatNumber(j.success_rows)}
                  </td>
                  <td className="px-4 py-3 font-semibold text-rose-600">
                    {formatNumber(j.error_rows)}
                  </td>
                  <td className="px-4 py-3">
                    {j.status === 'completed' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        Selesai
                      </span>
                    ) : (
                      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                        {j.status}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {j.error_rows > 0 && (
                      <button
                        onClick={() => inspectErrors(j)}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Eye className="h-3 w-3" />
                        Lihat Error
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(selectedJobErrors)}
        onClose={() => setSelectedJobErrors(null)}
        title={`Log Kesalahan Import: ${selectedJobErrors?.job?.file_name || ''}`}
        maxWidth="max-w-2xl"
      >
        {selectedJobErrors && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <p className="text-slate-500">
                Total {formatNumber(selectedJobErrors.errors.length)} baris bermasalah tercatat.
              </p>
              <button
                type="button"
                onClick={downloadImportErrorsExcel}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-900"
              >
                <Download className="h-3.5 w-3.5" />
                Unduh Error (.xlsx)
              </button>
            </div>
            <div className="max-h-80 overflow-auto rounded-xl border border-slate-100 dark:border-slate-800">
              <table className="w-full text-left">
                <thead className="sticky top-0 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase dark:bg-slate-800">
                  <tr>
                    <th className="px-3 py-2">Baris</th>
                    <th className="px-3 py-2">Kolom</th>
                    <th className="px-3 py-2">Pesan Kesalahan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedJobErrors.errors
                    .slice((errorPage - 1) * ERROR_PAGE_SIZE, errorPage * ERROR_PAGE_SIZE)
                    .map((err) => (
                      <tr key={err.id}>
                        <td className="px-3 py-2 font-mono">{err.row_number}</td>
                        <td className="px-3 py-2 font-mono text-amber-700">{err.column_name}</td>
                        <td className="px-3 py-2 text-rose-600">{err.error_message}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={errorPage}
              pageSize={ERROR_PAGE_SIZE}
              total={selectedJobErrors.errors.length}
              onPageChange={setErrorPage}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
