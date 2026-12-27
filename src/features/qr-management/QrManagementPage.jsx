import { useEffect, useState, useCallback } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  RefreshCw,
  ShieldOff,
  Search,
  Sparkles,
  Eye,
  Loader2,
  Copy,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { functionsApi } from '@/lib/axios';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pagination } from '@/components/ui/Pagination';
import { toast } from '@/stores/toastStore';
import { formatDateTimeWIB } from '@/utils/formatters';
import { fetchAllPages } from '@/utils/supabasePagination';

const PAGE_SIZE = 50;

export function QrManagementPage() {
  const [families, setFamilies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [bulkLoading, setBulkLoading] = useState(false);

  const [previewData, setPreviewData] = useState(null);
  const [actionModal, setActionModal] = useState(null); // { type: 'reissue' | 'revoke', family }
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadFamilies = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAllPages(() =>
        supabase
          .from('families')
          .select(`
            id, family_code, head_name, region, group_name, is_active,
            guardians(id, full_name, relation_to_family),
            family_qr_codes(id, token, status, issued_at, revoked_at, revoked_reason)
          `)
          .is('deleted_at', null)
          .eq('is_active', true)
          .order('family_code', { ascending: true })
      );
      setFamilies(data);
    } catch (err) {
      toast.error('Gagal memuat data QR', err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFamilies();
  }, [loadFamilies]);

  const callQrFunctionOrRpc = async (endpoint, body, rpcName, rpcParams = {}) => {
    try {
      const { data } = await functionsApi.post(endpoint, body);
      return data;
    } catch (edgeErr) {
      if (edgeErr?.status === 404 || edgeErr?.isNetworkError) {
        const { data, error } = await supabase.rpc(rpcName, rpcParams);
        if (error) throw error;
        return data;
      }
      throw edgeErr;
    }
  };

  const handleBulkGenerate = async () => {
    setBulkLoading(true);
    try {
      const data = await callQrFunctionOrRpc(
        '/generate-family-qr',
        { mode: 'bulk_missing' },
        'generate_missing_family_qrs'
      );
      toast.success(
        'Generate QR massal selesai',
        `${data?.generated_count || 0} keluarga baru mendapatkan QR Code 256-bit.`
      );
      loadFamilies();
    } catch (err) {
      toast.error('Gagal generate QR massal', err.message);
    } finally {
      setBulkLoading(false);
    }
  };

  const openQrPreview = async (fam, qr) => {
    try {
      const payload = `M2A:${qr.token}`;
      const dataUrl = await QRCode.toDataURL(payload, {
        width: 320,
        margin: 2,
        color: { dark: '#064e3b', light: '#ffffff' },
      });
      setPreviewData({ fam, qr, dataUrl, payload });
    } catch (err) {
      toast.error('Gagal merender QR', err.message);
    }
  };

  const handleConfirmAction = async (e) => {
    e.preventDefault();
    if (!actionModal) return;
    setSubmitting(true);
    try {
      if (actionModal.type === 'reissue') {
        const reissueReason = reason.trim() || 'Penerbitan ulang QR oleh Super Admin';
        await callQrFunctionOrRpc(
          '/generate-family-qr',
          { family_id: actionModal.family.id, reason: reissueReason },
          'generate_family_qr_token',
          { p_family_id: actionModal.family.id, p_reason: reissueReason }
        );
        toast.success('QR diterbitkan ulang', `Token QR lama otomatis dicabut.`);
      } else {
        const revokeReason = reason.trim() || 'Dinonaktifkan oleh Super Admin';
        await callQrFunctionOrRpc(
          '/revoke-family-qr',
          { family_id: actionModal.family.id, reason: revokeReason },
          'revoke_family_qr_token',
          { p_family_id: actionModal.family.id, p_reason: revokeReason }
        );
        toast.warning('QR dinonaktifkan', actionModal.family.head_name);
      }
      setActionModal(null);
      setReason('');
      loadFamilies();
    } catch (err) {
      toast.error('Aksi gagal', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = families.filter((f) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      f.family_code?.toLowerCase().includes(q) ||
      f.head_name?.toLowerCase().includes(q) ||
      f.region?.toLowerCase().includes(q)
    );
  });

  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const missingCount = families.filter(
    (f) => !(f.family_qr_codes || []).some((q) => q.status === 'active')
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Manajemen QR Code Keluarga (256-bit)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Satu keluarga mempunyai satu QR aktif permanen tanpa PII (tidak memuat nama, NIS, atau nomor HP).
          </p>
        </div>
        <button
          onClick={handleBulkGenerate}
          disabled={bulkLoading}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-900 disabled:opacity-60"
        >
          {bulkLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4 text-amber-300" />}
          Generate QR yang Belum Ada ({missingCount})
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative max-w-md">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cari kode keluarga atau nama kepala keluarga..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs outline-none focus:border-emerald-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-3">Keluarga</th>
                  <th className="px-4 py-3">Jumlah Wali</th>
                  <th className="px-4 py-3">Token QR (256-bit)</th>
                  <th className="px-4 py-3">Status QR</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paged.map((fam) => {
                  const activeQr = (fam.family_qr_codes || []).find((q) => q.status === 'active');
                  const lastQr = activeQr || fam.family_qr_codes?.[0];
                  return (
                    <tr key={fam.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <p className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                          {fam.family_code}
                        </p>
                        <p className="font-bold text-slate-900 dark:text-white">{fam.head_name}</p>
                      </td>
                      <td className="px-4 py-3">{fam.guardians?.length || 0} wali</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                        {activeQr
                          ? `${activeQr.token.slice(0, 12)}••••••••${activeQr.token.slice(-8)}`
                          : lastQr
                          ? `(Dicabut) ${lastQr.token.slice(0, 10)}...`
                          : 'Belum diterbitkan'}
                      </td>
                      <td className="px-4 py-3">
                        {activeQr ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <QrCode className="h-3 w-3" />
                            Aktif
                          </span>
                        ) : lastQr?.status === 'revoked' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                            Dinonaktifkan
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                            Belum Ada
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {activeQr && (
                            <button
                              onClick={() => openQrPreview(fam, activeQr)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                            >
                              <Eye className="h-3 w-3" />
                              Lihat QR
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setActionModal({ type: 'reissue', family: fam });
                              setReason(activeQr ? 'Kartu hilang / perlu pembaruan' : 'Penerbitan QR baru');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300"
                          >
                            <RefreshCw className="h-3 w-3" />
                            {activeQr ? 'Terbitkan Ulang' : 'Generate'}
                          </button>
                          {activeQr && (
                            <button
                              onClick={() => {
                                setActionModal({ type: 'revoke', family: fam });
                                setReason('');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              <ShieldOff className="h-3 w-3" />
                              Cabut
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={safePage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
        </div>
      )}

      {/* QR Preview Modal */}
      <Modal
        open={Boolean(previewData)}
        onClose={() => setPreviewData(null)}
        title={`QR Keluarga: ${previewData?.fam?.head_name || ''}`}
        subtitle={`Kode: ${previewData?.fam?.family_code || ''} · Diterbitkan ${formatDateTimeWIB(previewData?.qr?.issued_at)}`}
      >
        {previewData && (
          <div className="flex flex-col items-center space-y-4 text-center text-xs">
            <div className="rounded-2xl border-2 border-emerald-800/20 bg-white p-4 shadow-sm">
              <img src={previewData.dataUrl} alt="QR Keluarga" className="h-56 w-56" />
            </div>
            <div className="w-full rounded-xl bg-slate-50 p-3 text-left dark:bg-slate-800/60">
              <p className="text-[11px] font-semibold text-slate-500">Payload QR (Tanpa PII):</p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <code className="truncate font-mono text-[11px] text-emerald-800 dark:text-emerald-300">
                  {previewData.payload}
                </code>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(previewData.payload);
                    toast.success('Token disalin ke clipboard');
                  }}
                  className="shrink-0 rounded-lg bg-white px-2.5 py-1 font-semibold shadow-xs hover:bg-slate-100 dark:bg-slate-700"
                >
                  <Copy className="inline h-3 w-3 mr-1" />
                  Salin
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Reissue / Revoke Confirmation Modal */}
      <Modal
        open={Boolean(actionModal)}
        onClose={() => setActionModal(null)}
        title={
          actionModal?.type === 'reissue'
            ? `Terbitkan Ulang QR: ${actionModal?.family?.head_name || ''}`
            : `Nonaktifkan QR: ${actionModal?.family?.head_name || ''}`
        }
        subtitle={
          actionModal?.type === 'reissue'
            ? 'Token QR lama otomatis dicabut dan tidak bisa dipakai lagi di scanner.'
            : 'QR yang dinonaktifkan akan langsung ditolak oleh scanner.'
        }
      >
        <form onSubmit={handleConfirmAction} className="space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-semibold">Alasan (Masuk ke Audit Log) *</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Contoh: Kartu hilang / bocor / penggantian kartu"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setActionModal(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`rounded-xl px-4 py-2 font-bold text-white disabled:opacity-60 ${
                actionModal?.type === 'revoke'
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-emerald-800 hover:bg-emerald-900'
              }`}
            >
              {submitting ? 'Memproses...' : 'Konfirmasi'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
