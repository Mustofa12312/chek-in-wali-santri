import { useEffect, useState, useCallback } from 'react';
import QRCode from 'qrcode';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import {
  Printer,
  Download,
  CreditCard,
  MailOpen,
  Loader2,
  QrCode as QrIcon,
  Image as ImageIcon,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toast } from '@/stores/toastStore';
import { formatDateWIB, formatRelation } from '@/utils/formatters';
import { fetchAllPages } from '@/utils/supabasePagination';

async function loadImageAsDataUrl(url) {
  if (!url) return null;
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function sanitizeFilename(text) {
  return String(text || 'Keluarga')
    .replace(/[^a-zA-Z0-9\s_-]/g, '')
    .trim()
    .replace(/\s+/g, '_');
}

async function buildNamedQrPngDataUrl(fam, token) {
  const qrDataUrl = await QRCode.toDataURL(`M2A:${token}`, {
    width: 400,
    margin: 2,
    color: { dark: '#064e3b', light: '#ffffff' },
  });

  const canvas = document.createElement('canvas');
  canvas.width = 460;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');

  // White card background + subtle border
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#d1fae5';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  // Draw QR Code
  const img = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = qrDataUrl;
  });
  ctx.drawImage(img, 30, 24, 400, 400);

  // Family code
  ctx.fillStyle = '#064e3b';
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(fam.family_code || '', canvas.width / 2, 452);

  // Family head name
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 22px sans-serif';
  const nameText = String(fam.head_name || '');
  ctx.fillText(nameText.length > 30 ? `${nameText.slice(0, 28)}…` : nameText, canvas.width / 2, 486);

  // Region / group subtitle
  const subText = [fam.region, fam.group_name].filter(Boolean).join(' · ');
  if (subText) {
    ctx.fillStyle = '#64748b';
    ctx.font = '15px sans-serif';
    ctx.fillText(subText.length > 42 ? `${subText.slice(0, 40)}…` : subText, canvas.width / 2, 514);
  }

  const dataUrl = canvas.toDataURL('image/png');
  const safeName = sanitizeFilename(fam.head_name);
  const safeCode = sanitizeFilename(fam.family_code);
  return {
    dataUrl,
    filename: `QR_${safeCode}_${safeName}.png`,
  };
}

export function PrintingPage() {
  const [families, setFamilies] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  const [template, setTemplate] = useState('id_card'); // 'id_card' | 'invitation' | 'qr_only'
  const [scope, setScope] = useState('all'); // 'all' | 'single' | 'region' | 'group'
  const [selectedFamilyId, setSelectedFamilyId] = useState('');
  const [familyQuery, setFamilyQuery] = useState('');
  const [previewBlock, setPreviewBlock] = useState(0);
  const [selectedRegion, setSelectedRegion] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('');
  const [selectedEventId, setSelectedEventId] = useState('');
  const [layoutMode, setLayoutMode] = useState('grid_4'); // 'grid_4' | 'grid_6' | 'cr80' | 'a6'
  const [qrMap, setQrMap] = useState({});
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [pngProgress, setPngProgress] = useState({ current: 0, total: 0 });
  const [pdfProgress, setPdfProgress] = useState({ current: 0, total: 0 });

  const [branding, setBranding] = useState({
    pesantren_name: import.meta.env.VITE_PESANTREN_NAME || 'Pondok Pesantren Milad 2 Abad',
    pesantren_subtitle: import.meta.env.VITE_PESANTREN_SUBTITLE || 'Panitia Peringatan Milad 2 Abad',
    logo_url: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [fData, { data: eData, error: eErr }, { data: brandRow }] = await Promise.all([
        fetchAllPages(() =>
          supabase
            .from('families')
            .select(`
              id, family_code, head_name, region, group_name, address,
              guardians(id, full_name, relation_to_family, is_active),
              family_qr_codes(id, token, status)
            `)
            .is('deleted_at', null)
            .eq('is_active', true)
            .order('family_code', { ascending: true })
        ),
        supabase
          .from('events')
          .select('*')
          .order('start_date', { ascending: true }),
        supabase.from('app_settings').select('value').eq('key', 'branding').maybeSingle(),
      ]);
      if (eErr) throw eErr;
      if (brandRow?.value) {
        setBranding((prev) => ({ ...prev, ...brandRow.value }));
      }

      const validFamilies = (fData || []).filter((f) =>
        (f.family_qr_codes || []).some((q) => q.status === 'active')
      );
      setFamilies(validFamilies);
      setEvents(eData || []);
      if (validFamilies[0]) setSelectedFamilyId(validFamilies[0].id);
      if (eData?.[0]) setSelectedEventId(eData[0].id);
    } catch (err) {
      toast.error('Gagal memuat data cetak', err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const regions = [...new Set(families.map((f) => f.region).filter(Boolean))].sort();
  const groups = [...new Set(families.map((f) => f.group_name).filter(Boolean))].sort();
  const selectedEvent = events.find((e) => e.id === selectedEventId) || events[0];

  const targetFamilies = families.filter((f) => {
    if (scope === 'single') return f.id === selectedFamilyId;
    if (scope === 'region' && selectedRegion) return f.region === selectedRegion;
    if (scope === 'group' && selectedGroup) return f.group_name === selectedGroup;
    return true;
  });

  const cardsPerPage =
    template === 'invitation'
      ? 1
      : layoutMode === 'grid_6'
      ? 6
      : layoutMode === 'grid_4'
      ? 4
      : 1;

  const pages = [];
  for (let i = 0; i < targetFamilies.length; i += cardsPerPage) {
    pages.push(targetFamilies.slice(i, i + cardsPerPage));
  }

  const previewPageSize = 10;
  const totalPreviewBlocks = Math.max(1, Math.ceil(pages.length / previewPageSize));
  const safePreviewBlock = Math.min(previewBlock, totalPreviewBlocks - 1);
  const previewPages = pages.slice(
    safePreviewBlock * previewPageSize,
    (safePreviewBlock + 1) * previewPageSize
  );

  const searchableFamilies = familyQuery.trim()
    ? families.filter((f) => {
        const q = familyQuery.toLowerCase();
        return (
          f.family_code?.toLowerCase().includes(q) ||
          f.head_name?.toLowerCase().includes(q)
        );
      })
    : families;

  const visiblePreviewIdsKey = previewPages
    .flat()
    .map((f) => f.id)
    .join(',');

  useEffect(() => {
    const visibleFamilies = previewPages.flat();
    const missing = visibleFamilies.filter((f) => !qrMap[f.id]);
    if (missing.length === 0) return;

    let cancelled = false;
    Promise.all(
      missing.map(async (f) => {
        const activeQr = (f.family_qr_codes || []).find((q) => q.status === 'active');
        if (!activeQr) return null;
        const url = await QRCode.toDataURL(`M2A:${activeQr.token}`, {
          width: 240,
          margin: 1,
          color: { dark: '#064e3b', light: '#ffffff' },
        });
        return [f.id, url];
      })
    ).then((entries) => {
      if (cancelled) return;
      const validEntries = entries.filter(Boolean);
      if (validEntries.length > 0) {
        setQrMap((prev) => ({ ...prev, ...Object.fromEntries(validEntries) }));
      }
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visiblePreviewIdsKey]);

  const triggerPngDownload = (dataUrl, filename) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadSingleQrPng = async (fam) => {
    const activeQr = (fam.family_qr_codes || []).find((q) => q.status === 'active');
    if (!activeQr) {
      toast.warning('QR tidak tersedia', `Keluarga ${fam.head_name} belum memiliki QR aktif.`);
      return;
    }
    try {
      const { dataUrl, filename } = await buildNamedQrPngDataUrl(fam, activeQr.token);
      triggerPngDownload(dataUrl, filename);
      toast.success('QR PNG diunduh', filename);
    } catch (err) {
      toast.error('Gagal mengunduh QR PNG', err.message);
    }
  };

  const handleDownloadAllQrPng = async () => {
    if (targetFamilies.length === 0) {
      toast.warning('Tidak ada data', 'Pilih minimal satu keluarga yang memiliki QR aktif.');
      return;
    }

    if (targetFamilies.length === 1) {
      await handleDownloadSingleQrPng(targetFamilies[0]);
      return;
    }

    setDownloadingPng(true);
    setPngProgress({ current: 0, total: targetFamilies.length });
    try {
      const zip = new JSZip();
      const folder = zip.folder('QR_Wali_Santri');
      const usedNames = new Set();
      let count = 0;

      for (let i = 0; i < targetFamilies.length; i++) {
        if (i > 0 && i % 15 === 0) {
          setPngProgress({ current: i, total: targetFamilies.length });
          await new Promise((resolve) => setTimeout(resolve, 0));
        }

        const fam = targetFamilies[i];
        const activeQr = (fam.family_qr_codes || []).find((q) => q.status === 'active');
        if (!activeQr) continue;

        const { dataUrl, filename } = await buildNamedQrPngDataUrl(fam, activeQr.token);
        let finalName = filename;
        if (usedNames.has(finalName)) {
          finalName = filename.replace(/\.png$/, `_${fam.id.slice(0, 6)}.png`);
        }
        usedNames.add(finalName);

        const base64Data = dataUrl.split(',')[1];
        folder.file(finalName, base64Data, { base64: true });
        count++;
      }

      setPngProgress({ current: targetFamilies.length, total: targetFamilies.length });
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const zipUrl = URL.createObjectURL(zipBlob);
      const scopeSlug =
        scope === 'region' && selectedRegion
          ? `_${sanitizeFilename(selectedRegion)}`
          : scope === 'group' && selectedGroup
          ? `_${sanitizeFilename(selectedGroup)}`
          : '';
      triggerPngDownload(zipUrl, `QR_Keluarga_Milad_2_Abad${scopeSlug}_${count}_Keluarga.zip`);
      setTimeout(() => URL.revokeObjectURL(zipUrl), 1000);

      toast.success('ZIP QR berhasil dibuat', `${count} gambar QR bernama keluarga siap diunduh.`);
    } catch (err) {
      toast.error('Gagal mengemas QR ZIP', err.message);
    } finally {
      setDownloadingPng(false);
      setPngProgress({ current: 0, total: 0 });
    }
  };

  const handleDownloadPdf = async () => {
    if (targetFamilies.length === 0) {
      toast.warning('Tidak ada data', 'Pilih minimal satu keluarga yang memiliki QR aktif.');
      return;
    }
    setGeneratingPdf(true);
    setPdfProgress({ current: 0, total: targetFamilies.length });

    try {
      const pesantrenName = branding.pesantren_name || 'Pondok Pesantren Milad 2 Abad';
      const logoDataUrl = await loadImageAsDataUrl(branding.logo_url);

      const isCr80 = template === 'id_card' && layoutMode === 'cr80';
      const isA6 = template === 'id_card' && layoutMode === 'a6';
      const PDF_BATCH_SIZE = 250;
      const totalItems = targetFamilies.length;
      const totalParts = Math.ceil(totalItems / PDF_BATCH_SIZE);

      for (let partIdx = 0; partIdx < totalParts; partIdx++) {
        const start = partIdx * PDF_BATCH_SIZE;
        const end = Math.min(start + PDF_BATCH_SIZE, totalItems);
        const batchFamilies = targetFamilies.slice(start, end);

        const doc = isCr80
          ? new jsPDF({ orientation: 'landscape', unit: 'mm', format: [85.6, 54] })
          : isA6
          ? new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a6' })
          : new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

        for (let idx = 0; idx < batchFamilies.length; idx++) {
          const globalIdx = start + idx;
          if (globalIdx > 0 && globalIdx % 15 === 0) {
            setPdfProgress({ current: globalIdx, total: totalItems });
            await new Promise((resolve) => setTimeout(resolve, 0));
          }

          const fam = batchFamilies[idx];
        const activeQr = fam.family_qr_codes.find((q) => q.status === 'active');
        const qrDataUrl =
          qrMap[fam.id] ||
          (await QRCode.toDataURL(`M2A:${activeQr.token}`, {
            width: 280,
            margin: 1,
            color: { dark: '#064e3b', light: '#ffffff' },
          }));

        const guardianLines = (fam.guardians || [])
          .filter((g) => g.is_active)
          .map((g) => `• ${g.full_name} (${formatRelation(g.relation_to_family)})`);

        if (template === 'invitation') {
          if (idx > 0) doc.addPage();
          doc.setFillColor(6, 78, 59);
          doc.rect(0, 0, 210, 38, 'F');
          doc.setDrawColor(212, 175, 55);
          doc.setLineWidth(1.2);
          doc.line(15, 38, 195, 38);

          if (logoDataUrl) {
            doc.addImage(logoDataUrl, 'PNG', 16, 7, 22, 22);
          }

          doc.setTextColor(253, 230, 138);
          doc.setFontSize(11);
          doc.text(pesantrenName.toUpperCase(), 105, 14, { align: 'center' });
          doc.setTextColor(255, 255, 255);
          doc.setFontSize(18);
          doc.text('UNDANGAN RESMI WALI SANTRI', 105, 25, { align: 'center' });
          doc.setFontSize(10);
          doc.text(selectedEvent?.name || 'Rangkaian Acara Milad 2 Abad', 105, 32, { align: 'center' });

          doc.setTextColor(15, 23, 42);
          doc.setFontSize(11);
          doc.text('Kepada Yth. Bapak/Ibu/Wali Santri:', 20, 52);
          doc.setFontSize(15);
          doc.text(fam.head_name, 20, 60);
          doc.setFontSize(10);
          doc.setTextColor(71, 85, 105);
          doc.text(`Nomor Keluarga: ${fam.family_code}  |  ${fam.region || '-'} / ${fam.group_name || '-'}`, 20, 67);

          const guardianText = (fam.guardians || [])
            .filter((g) => g.is_active)
            .map((g) => `${g.full_name} (${formatRelation(g.relation_to_family)})`)
            .join(', ');
          doc.text(`Anggota Wali Terdaftar: ${guardianText || '-'}`, 20, 74, { maxWidth: 170 });

          doc.setDrawColor(203, 213, 225);
          doc.setFillColor(248, 250, 252);
          doc.roundedRect(20, 86, 170, 34, 3, 3, 'FD');
          doc.setTextColor(6, 78, 59);
          doc.setFontSize(11);
          doc.text(`Kegiatan: ${selectedEvent?.name || 'Milad 2 Abad'}`, 26, 95);
          doc.setTextColor(51, 65, 85);
          doc.setFontSize(10);
          doc.text(`Tanggal: ${formatDateWIB(selectedEvent?.start_date)}`, 26, 103);
          doc.text(`Lokasi: ${selectedEvent?.location || 'Area Pondok Pesantren'}`, 26, 111);

          doc.addImage(qrDataUrl, 'PNG', 75, 132, 60, 60);
          doc.setFontSize(10);
          doc.setTextColor(6, 78, 59);
          doc.text('QR CODE KELUARGA (BERLAKU UNTUK SELURUH RANGKAIAN ACARA)', 105, 200, { align: 'center' });

          doc.setFillColor(254, 252, 232);
          doc.setDrawColor(212, 175, 55);
          doc.roundedRect(20, 212, 170, 42, 3, 3, 'FD');
          doc.setTextColor(120, 53, 15);
          doc.setFontSize(10);
          doc.text('Petunjuk Registrasi Kehadiran:', 26, 221);
          doc.setFontSize(9);
          doc.text('1. Tunjukkan QR Code keluarga ini kepada Petugas Pos Registrasi saat tiba di lokasi.', 26, 229);
          doc.text('2. Petugas akan memverifikasi wali yang hadir secara langsung di tempat.', 26, 236);
          doc.text('3. Satu QR berlaku untuk seluruh rangkaian acara Milad 2 Abad.', 26, 243);

          doc.setTextColor(100, 116, 139);
          doc.setFontSize(8);
          doc.text(`Halaman ${globalIdx + 1} dari ${totalItems}  ·  ${fam.family_code}`, 105, 285, { align: 'center' });
        } else if (isCr80) {
          if (idx > 0) doc.addPage();
          doc.setFillColor(6, 78, 59);
          doc.rect(0, 0, 85.6, 13, 'F');
          if (logoDataUrl) {
            doc.addImage(logoDataUrl, 'PNG', 3, 2, 9, 9);
          }
          doc.setTextColor(253, 230, 138);
          doc.setFontSize(6.5);
          doc.text(pesantrenName.toUpperCase(), 45, 5.5, { align: 'center' });
          doc.setTextColor(255, 255, 255);
          doc.setFontSize(8);
          doc.text(selectedEvent?.name || 'MILAD 2 ABAD', 45, 10.5, { align: 'center', maxWidth: 68 });

          doc.addImage(qrDataUrl, 'PNG', 55.6, 16, 26, 26);
          doc.setTextColor(6, 78, 59);
          doc.setFontSize(7.5);
          doc.text(fam.family_code, 4, 20);
          doc.setTextColor(15, 23, 42);
          doc.setFontSize(8.5);
          doc.text(fam.head_name, 4, 25, { maxWidth: 49 });
          doc.setTextColor(71, 85, 105);
          doc.setFontSize(6.5);
          doc.text(guardianLines.slice(0, 3), 4, 33, { maxWidth: 49 });
          doc.setDrawColor(212, 175, 55);
          doc.line(3, 47, 82.6, 47);
          doc.setFontSize(6);
          doc.text(`${fam.region || '-'} · ${fam.group_name || '-'} (${globalIdx + 1}/${totalItems})`, 4, 51);
        } else if (isA6) {
          if (idx > 0) doc.addPage();
          doc.setFillColor(6, 78, 59);
          doc.rect(0, 0, 105, 24, 'F');
          if (logoDataUrl) {
            doc.addImage(logoDataUrl, 'PNG', 6, 4, 15, 15);
          }
          doc.setTextColor(253, 230, 138);
          doc.setFontSize(8);
          doc.text(pesantrenName.toUpperCase(), 58, 10, { align: 'center' });
          doc.setTextColor(255, 255, 255);
          doc.setFontSize(11);
          doc.text(selectedEvent?.name || 'MILAD 2 ABAD', 58, 18, { align: 'center', maxWidth: 74 });

          doc.addImage(qrDataUrl, 'PNG', 30, 30, 45, 45);
          doc.setTextColor(6, 78, 59);
          doc.setFontSize(9.5);
          doc.text(fam.family_code, 52.5, 83, { align: 'center' });
          doc.setTextColor(15, 23, 42);
          doc.setFontSize(12);
          doc.text(fam.head_name, 52.5, 91, { align: 'center', maxWidth: 92 });
          doc.setTextColor(71, 85, 105);
          doc.setFontSize(8.5);
          doc.text(guardianLines.slice(0, 5), 12, 102, { maxWidth: 82 });
          doc.setDrawColor(212, 175, 55);
          doc.line(10, 136, 95, 136);
          doc.setFontSize(7.5);
          doc.text(`${fam.region || '-'} · ${fam.group_name || '-'}  |  Hal. ${globalIdx + 1}/${totalItems}`, 52.5, 142, { align: 'center' });
        } else if (template === 'qr_only') {
          const perPage = layoutMode === 'grid_6' ? 6 : 4;
          const posInPage = idx % perPage;
          if (idx > 0 && posInPage === 0) doc.addPage();

          const col = posInPage % 2;
          const row = Math.floor(posInPage / 2);
          const x = 14 + col * 94;
          const y = 16 + row * 84;
          const w = 88;
          const h = 76;

          doc.setDrawColor(209, 250, 229);
          doc.setFillColor(255, 255, 255);
          doc.roundedRect(x, y, w, h, 3, 3, 'FD');

          doc.addImage(qrDataUrl, 'PNG', x + (w - 46) / 2, y + 5, 46, 46);

          doc.setTextColor(6, 78, 59);
          doc.setFontSize(8.5);
          doc.text(fam.family_code, x + w / 2, y + 57, { align: 'center' });

          doc.setTextColor(15, 23, 42);
          doc.setFontSize(10);
          doc.text(fam.head_name, x + w / 2, y + 63, { align: 'center', maxWidth: w - 10 });

          doc.setTextColor(100, 116, 139);
          doc.setFontSize(7.5);
          doc.text(`${fam.region || '-'} · ${fam.group_name || '-'}`, x + w / 2, y + 70, {
            align: 'center',
            maxWidth: w - 10,
          });

          if (posInPage === perPage - 1 || idx === batchFamilies.length - 1) {
            const pageNum = Math.floor(globalIdx / perPage) + 1;
            const totalPages = Math.ceil(totalItems / perPage);
            doc.setTextColor(100, 116, 139);
            doc.setFontSize(8);
            doc.text(`Halaman ${pageNum} dari ${totalPages}`, 105, 288, { align: 'center' });
          }
        } else {
          // A4 Grid (4 or 6 cards per page)
          const perPage = layoutMode === 'grid_6' ? 6 : 4;
          const posInPage = idx % perPage;
          if (idx > 0 && posInPage === 0) doc.addPage();

          const col = posInPage % 2;
          const row = Math.floor(posInPage / 2);
          const x = 14 + col * 94;
          const y = 16 + row * 84;
          const w = 88;
          const h = 76;

          doc.setDrawColor(6, 78, 59);
          doc.setFillColor(255, 255, 255);
          doc.roundedRect(x, y, w, h, 3, 3, 'FD');

          doc.setFillColor(6, 78, 59);
          doc.rect(x, y, w, 16, 'F');
          if (logoDataUrl) {
            doc.addImage(logoDataUrl, 'PNG', x + 3, y + 2.5, 11, 11);
          }
          doc.setTextColor(253, 230, 138);
          doc.setFontSize(7.5);
          doc.text(pesantrenName.toUpperCase(), x + w / 2 + (logoDataUrl ? 4 : 0), y + 6.5, { align: 'center' });
          doc.setTextColor(255, 255, 255);
          doc.setFontSize(9.5);
          doc.text(selectedEvent?.name || 'MILAD 2 ABAD', x + w / 2 + (logoDataUrl ? 4 : 0), y + 12.5, {
            align: 'center',
            maxWidth: w - 18,
          });

          doc.addImage(qrDataUrl, 'PNG', x + w - 34, y + 20, 30, 30);

          doc.setTextColor(6, 78, 59);
          doc.setFontSize(8);
          doc.text(fam.family_code, x + 5, y + 24);
          doc.setTextColor(15, 23, 42);
          doc.setFontSize(9.5);
          doc.text(fam.head_name, x + 5, y + 30, { maxWidth: 46 });

          doc.setTextColor(71, 85, 105);
          doc.setFontSize(7.5);
          doc.text(guardianLines.slice(0, 4), x + 5, y + 40, { maxWidth: 46 });

          doc.setDrawColor(212, 175, 55);
          doc.line(x + 4, y + h - 10, x + w - 4, y + h - 10);
          doc.setTextColor(100, 116, 139);
          doc.setFontSize(7);
          doc.text(`${fam.region || '-'} · ${fam.group_name || '-'}`, x + 5, y + h - 4.5);

          if (posInPage === perPage - 1 || idx === batchFamilies.length - 1) {
            const pageNum = Math.floor(globalIdx / perPage) + 1;
            const totalPages = Math.ceil(totalItems / perPage);
            doc.setTextColor(100, 116, 139);
            doc.setFontSize(8);
            doc.text(`Halaman ${pageNum} dari ${totalPages}`, 105, 288, { align: 'center' });
          }
        }
      }

        const partSuffix = totalParts > 1 ? `_Part${partIdx + 1}_of_${totalParts}` : '';
        const singleSlug =
          targetFamilies.length === 1 ? `_${sanitizeFilename(targetFamilies[0].head_name)}` : '';
        const filename =
          template === 'invitation'
            ? `Undangan_Milad_2_Abad${singleSlug}_${targetFamilies.length}_Keluarga${partSuffix}.pdf`
            : template === 'qr_only'
            ? `QR_Keluarga_Milad_2_Abad${singleSlug}_${targetFamilies.length}_Keluarga${partSuffix}.pdf`
            : `IDCard_${layoutMode}_Milad_2_Abad${singleSlug}_${targetFamilies.length}_Keluarga${partSuffix}.pdf`;
        doc.save(filename);
      }

      setPdfProgress({ current: totalItems, total: totalItems });
      toast.success(
        'PDF berhasil dibuat',
        totalParts > 1
          ? `${totalParts} file PDF (maks. ${PDF_BATCH_SIZE} keluarga/file) diunduh.`
          : `${totalItems} keluarga siap cetak.`
      );
    } catch (err) {
      toast.error('Gagal membuat PDF', err.message);
    } finally {
      setGeneratingPdf(false);
      setPdfProgress({ current: 0, total: 0 });
    }
  };

  return (
    <div className="space-y-6">
      {/* Control Panel (no-print) */}
      <div className="no-print space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Cetak ID Card & Undangan Resmi
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Preview langsung, cetak massal / per wilayah / per kelompok, ukuran CR80 / A6 / A4, atau unduh PDF siap cetak.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Printer className="h-4 w-4 text-emerald-700" />
              Cetak Browser
            </button>
            <button
              onClick={handleDownloadAllQrPng}
              disabled={downloadingPng || targetFamilies.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 shadow-xs hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              {downloadingPng ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Mengemas ZIP ({pngProgress.current}/{pngProgress.total})
                </>
              ) : (
                <>
                  <ImageIcon className="h-4 w-4" />
                  {targetFamilies.length === 1
                    ? 'Download QR PNG (1)'
                    : `Download Semua QR (ZIP · ${targetFamilies.length})`}
                </>
              )}
            </button>
            <button
              onClick={handleDownloadPdf}
              disabled={generatingPdf || targetFamilies.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-900 disabled:opacity-60"
            >
              {generatingPdf ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Membuat PDF ({pdfProgress.current}/{pdfProgress.total})
                </>
              ) : (
                <>
                  <Download className="h-4 w-4 text-amber-300" />
                  Download PDF ({targetFamilies.length} Keluarga)
                </>
              )}
            </button>
          </div>
        </div>

        {/* Settings Bar */}
        <div className="grid gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 text-xs sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <label className="mb-1 block font-semibold text-slate-500">Template Dokumen</label>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setTemplate('id_card')}
                className={`flex items-center justify-center gap-1 rounded-xl py-2 font-bold ${
                  template === 'id_card'
                    ? 'bg-emerald-800 text-white'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <CreditCard className="h-3.5 w-3.5" />
                ID Card
              </button>
              <button
                type="button"
                onClick={() => setTemplate('invitation')}
                className={`flex items-center justify-center gap-1 rounded-xl py-2 font-bold ${
                  template === 'invitation'
                    ? 'bg-emerald-800 text-white'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <MailOpen className="h-3.5 w-3.5" />
                Undangan
              </button>
              <button
                type="button"
                onClick={() => setTemplate('qr_only')}
                className={`flex items-center justify-center gap-1 rounded-xl py-2 font-bold ${
                  template === 'qr_only'
                    ? 'bg-emerald-800 text-white'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <QrIcon className="h-3.5 w-3.5" />
                QR Saja
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-500">Identitas Acara</label>
            <select
              value={selectedEventId}
              onChange={(e) => setSelectedEventId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none dark:border-slate-700 dark:bg-slate-800"
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-500">Target Cetak</label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="all">Cetak Massal (Semua Aktif)</option>
              <option value="single">Satu Keluarga</option>
              <option value="region">Berdasarkan Wilayah</option>
              <option value="group">Berdasarkan Kelompok</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-500">Filter Target</label>
            {scope === 'single' ? (
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={familyQuery}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFamilyQuery(val);
                    const q = val.trim().toLowerCase();
                    if (q) {
                      const first = families.find(
                        (f) =>
                          f.family_code?.toLowerCase().includes(q) ||
                          f.head_name?.toLowerCase().includes(q)
                      );
                      if (first) setSelectedFamilyId(first.id);
                    }
                  }}
                  placeholder="Cari kode/nama keluarga..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
                />
                <select
                  value={selectedFamilyId}
                  onChange={(e) => setSelectedFamilyId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none dark:border-slate-700 dark:bg-slate-800"
                >
                  {searchableFamilies.slice(0, 200).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.family_code} — {f.head_name}
                    </option>
                  ))}
                </select>
              </div>
            ) : scope === 'region' ? (
              <select
                value={selectedRegion}
                onChange={(e) => setSelectedRegion(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">-- Pilih Wilayah --</option>
                {regions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            ) : scope === 'group' ? (
              <select
                value={selectedGroup}
                onChange={(e) => setSelectedGroup(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">-- Pilih Kelompok --</option>
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-500 dark:border-slate-700 dark:bg-slate-800">
                Semua ({families.length} keluarga)
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-500">Ukuran & Layout</label>
            <select
              value={layoutMode}
              onChange={(e) => setLayoutMode(e.target.value)}
              disabled={template === 'invitation'}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="grid_4">4 Kartu / Halaman (A4)</option>
              <option value="grid_6">6 Kartu / Halaman (A4)</option>
              <option value="cr80">Kartu CR80 Satuan (85.6×54mm)</option>
              <option value="a6">Kartu A6 Satuan (105×148mm)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Live Preview */}
      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
        </div>
      ) : (
        <div className="space-y-8">
          {pages.length > previewPageSize && (
            <div className="no-print mx-auto flex max-w-4xl items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Preview Halaman {safePreviewBlock * previewPageSize + 1}–
                {Math.min((safePreviewBlock + 1) * previewPageSize, pages.length)} dari {pages.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePreviewBlock === 0}
                  onClick={() => setPreviewBlock((b) => Math.max(0, b - 1))}
                  className="rounded-lg border border-slate-200 px-3 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
                >
                  ← Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={safePreviewBlock >= totalPreviewBlocks - 1}
                  onClick={() => setPreviewBlock((b) => Math.min(totalPreviewBlocks - 1, b + 1))}
                  className="rounded-lg border border-slate-200 px-3 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
                >
                  Berikutnya →
                </button>
              </div>
            </div>
          )}
          {previewPages.map((pageFamilies, pageIdx) => (
            <div
              key={pageIdx}
              className="print-page-break mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800"
            >
              <div
                className={
                  template === 'invitation' || ['cr80', 'a6'].includes(layoutMode)
                    ? 'space-y-4'
                    : 'grid grid-cols-1 gap-4 sm:grid-cols-2'
                }
              >
                {pageFamilies.map((fam) =>
                  template === 'id_card' ? (
                    <div
                      key={fam.id}
                      className={`print-break-inside-avoid overflow-hidden rounded-2xl border-2 border-emerald-900 bg-white text-slate-900 shadow-xs ${
                        layoutMode === 'cr80'
                          ? 'mx-auto max-w-sm'
                          : layoutMode === 'a6'
                          ? 'mx-auto max-w-md'
                          : ''
                      }`}
                    >
                      <div className="islamic-pattern flex items-center justify-between border-b-2 border-amber-400 px-4 py-3 text-white">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-amber-300/40 bg-emerald-950/60 text-amber-300">
                            {branding.logo_url ? (
                              <img src={branding.logo_url} alt="Logo" className="h-full w-full object-contain bg-white p-0.5" />
                            ) : (
                              <QrIcon className="h-4 w-4" />
                            )}
                          </div>
                          <div>
                            <p className="text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                              {branding.pesantren_name}
                            </p>
                            <p className="text-xs font-extrabold">{selectedEvent?.name || 'Milad 2 Abad'}</p>
                          </div>
                        </div>
                        <span className="rounded-md bg-amber-400 px-2 py-0.5 font-mono text-[10px] font-extrabold text-emerald-950">
                          {fam.family_code}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-4 p-4">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p className="text-[10px] font-bold tracking-wider text-emerald-700 uppercase">
                            Kartu Identitas Keluarga Wali
                          </p>
                          <p className="truncate text-sm font-extrabold text-slate-900">
                            {fam.head_name}
                          </p>
                          <div className="space-y-0.5 pt-1 text-[11px] text-slate-600">
                            {(fam.guardians || [])
                              .filter((g) => g.is_active)
                              .map((g) => (
                                <p key={g.id} className="truncate">
                                  • {g.full_name} ({formatRelation(g.relation_to_family)})
                                </p>
                              ))}
                          </div>
                        </div>
                        <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-1.5">
                          {qrMap[fam.id] && (
                            <img src={qrMap[fam.id]} alt="QR" className="h-24 w-24" />
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-100 bg-stone-50 px-4 py-2 text-[10px] text-slate-500">
                        <span>{fam.region || 'Umum'}</span>
                        <span className="font-semibold text-emerald-800">{fam.group_name || '-'}</span>
                      </div>
                    </div>
                  ) : template === 'qr_only' ? (
                    <div
                      key={fam.id}
                      className="print-break-inside-avoid flex flex-col items-center justify-between rounded-2xl border border-emerald-200 bg-white p-5 text-center text-slate-900 shadow-xs"
                    >
                      <div className="rounded-xl border border-slate-100 bg-white p-2">
                        {qrMap[fam.id] && (
                          <img src={qrMap[fam.id]} alt={`QR ${fam.head_name}`} className="h-40 w-40" />
                        )}
                      </div>
                      <div className="mt-3 w-full space-y-0.5">
                        <p className="font-mono text-xs font-extrabold text-emerald-800">
                          {fam.family_code}
                        </p>
                        <p className="truncate text-sm font-extrabold text-slate-900">
                          {fam.head_name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {fam.region || 'Umum'} · {fam.group_name || '-'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadSingleQrPng(fam)}
                        className="no-print mt-3 inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800 transition hover:bg-emerald-100"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        Unduh PNG ({fam.family_code})
                      </button>
                    </div>
                  ) : (
                    <div
                      key={fam.id}
                      className="print-break-inside-avoid overflow-hidden rounded-2xl border-2 border-emerald-900 bg-white text-slate-900"
                    >
                      <div className="islamic-pattern flex flex-col items-center border-b-4 border-amber-400 px-6 py-6 text-center text-white">
                        {branding.logo_url && (
                          <img
                            src={branding.logo_url}
                            alt="Logo Pesantren"
                            className="mb-2 h-12 w-12 rounded-xl bg-white p-1 object-contain"
                          />
                        )}
                        <p className="text-xs font-bold tracking-widest text-amber-300 uppercase">
                          {branding.pesantren_name}
                        </p>
                        <h3 className="mt-1 font-serif text-2xl font-bold">
                          UNDANGAN RESMI WALI SANTRI
                        </h3>
                        <p className="mt-1 text-xs text-emerald-100">{selectedEvent?.name}</p>
                      </div>

                      <div className="space-y-5 p-6 text-xs">
                        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                          <div>
                            <p className="text-slate-500">Kepada Yth. Bapak/Ibu/Wali Santri:</p>
                            <p className="mt-0.5 text-lg font-extrabold text-slate-900">
                              {fam.head_name}
                            </p>
                            <p className="font-mono text-[11px] font-semibold text-emerald-700">
                              Nomor Keluarga: {fam.family_code} · {fam.region || '-'}
                            </p>
                          </div>
                          <div className="shrink-0 rounded-xl border-2 border-emerald-800/20 p-2 text-center">
                            {qrMap[fam.id] && (
                              <img src={qrMap[fam.id]} alt="QR Undangan" className="mx-auto h-28 w-28" />
                            )}
                            <p className="mt-1 text-[9px] font-bold text-emerald-800">
                              QR KELUARGA RESMI
                            </p>
                          </div>
                        </div>

                        <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-4">
                          <p className="font-bold text-emerald-900">{selectedEvent?.name}</p>
                          <p>Waktu: {formatDateWIB(selectedEvent?.start_date)}</p>
                          <p>Tempat: {selectedEvent?.location}</p>
                        </div>

                        <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 text-[11px] text-amber-950">
                          <p className="font-bold">Petunjuk Registrasi Kehadiran:</p>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4">
                            <li>Bawa undangan ini (cetak atau digital) saat menghadiri acara.</li>
                            <li>Tunjukkan QR Code di meja Pos Registrasi untuk pemindaian cepat.</li>
                            <li>Satu QR berlaku untuk seluruh anggota wali dalam keluarga pada rangkaian Milad 2 Abad.</li>
                          </ul>
                        </div>
                      </div>
                    </div>
                  )
                )}
              </div>

              <div className="mt-4 border-t border-slate-100 pt-2 text-center text-[11px] text-slate-400">
                Halaman {pageIdx + 1} dari {pages.length} · Preview Cetak Otomatis
              </div>
            </div>
          ))}
          {pages.length > 10 && (
            <p className="no-print text-center text-xs text-slate-500">
              Menampilkan 10 halaman pertama di preview. Gunakan tombol <strong>Download PDF</strong> untuk mengunduh seluruh {pages.length} halaman.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
