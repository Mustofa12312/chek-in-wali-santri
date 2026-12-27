import { useEffect, useState, useRef, useCallback } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  Keyboard,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Volume2,
  VolumeX,
  QrCode,
  Users,
  GraduationCap,
  Clock,
  WifiOff,
  Loader2,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { functionsApi } from '@/lib/axios';
import { useAuthStore } from '@/stores/authStore';
import { isSuperAdmin } from '@/lib/permissions';
import { toast } from '@/stores/toastStore';
import { formatTimeWIB, formatDateTimeWIB, formatRelation } from '@/utils/formatters';
import {
  playScanValidSound,
  playCheckinSuccessSound,
  playWarningSound,
  playErrorSound,
} from '@/utils/sound';

export function ScannerPage() {
  const { roleCode, assignments, isOnline, user } = useAuthStore();
  const superAdmin = isSuperAdmin(roleCode);

  const [events, setEvents] = useState([]);
  const [locations, setLocations] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [selectedLocationId, setSelectedLocationId] = useState('');

  const [scanMode, setScanMode] = useState('usb'); // 'camera' | 'usb'
  const [soundOn, setSoundOn] = useState(true);
  const [cameraRunning, setCameraRunning] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const [manualToken, setManualToken] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [scanError, setScanError] = useState(null);
  const [verifiedData, setVerifiedData] = useState(null);
  const [activeToken, setActiveToken] = useState('');
  const [selectedGuardians, setSelectedGuardians] = useState([]);

  const [useOverride, setUseOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkinResults, setCheckinResults] = useState(null);

  const [posStats, setPosStats] = useState({ totalToday: 0, recent: [] });

  const qrInstanceRef = useRef(null);
  const lastScannedRef = useRef({ token: '', time: 0 });
  const hidBufferRef = useRef({ text: '', lastKeyTime: 0 });
  const resultPanelRef = useRef(null);

  useEffect(() => {
    if ((verifiedData || scanError) && typeof window !== 'undefined' && window.innerWidth < 1024) {
      resultPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [verifiedData, scanError]);

  // Load assigned events & check-in locations
  useEffect(() => {
    const loadContext = async () => {
      const [{ data: evData }, { data: locData }] = await Promise.all([
        supabase.from('events').select('*').in('status', ['active', 'scheduled', 'draft']).order('start_date'),
        supabase.from('checkin_locations').select('*').eq('is_active', true).order('code'),
      ]);

      let availEvents = evData || [];
      let availLocs = locData || [];

      if (!superAdmin && assignments.length > 0) {
        const assignedEvIds = new Set(assignments.map((a) => a.event_id));
        availEvents = availEvents.filter((e) => assignedEvIds.has(e.id));
      }

      setEvents(availEvents);
      setLocations(availLocs);

      const defaultEvent = availEvents.find((e) => e.status === 'active') || availEvents[0];
      if (defaultEvent) {
        setSelectedEventId(defaultEvent.id);
      }
    };
    loadContext();
  }, [superAdmin, assignments]);

  // Filter locations for selected event
  const eventLocations = locations.filter((loc) => {
    const matchesEvent = !loc.event_id || loc.event_id === selectedEventId;
    if (!matchesEvent) return false;
    if (superAdmin) return true;
    const relevantAssign = assignments.filter((a) => a.event_id === selectedEventId);
    if (relevantAssign.some((a) => !a.location_id)) return true;
    return relevantAssign.some((a) => a.location_id === loc.id);
  });

  useEffect(() => {
    if (eventLocations.length > 0 && !eventLocations.some((l) => l.id === selectedLocationId)) {
      setSelectedLocationId(eventLocations[0].id);
    }
  }, [selectedEventId, eventLocations, selectedLocationId]);

  const loadPosHistory = useCallback(async () => {
    if (!selectedEventId || !selectedLocationId) return;
    let query = supabase
      .from('attendance')
      .select(`
        id, checked_in_at, method, status,
        guardians(full_name, relation_to_family),
        families(family_code, head_name),
        checkin_locations(name)
      `)
      .eq('event_id', selectedEventId)
      .eq('location_id', selectedLocationId)
      .neq('status', 'cancelled')
      .order('checked_in_at', { ascending: false })
      .limit(12);

    const { data } = await query;
    const { count: posCount } = await supabase
      .from('attendance')
      .select('*', { count: 'exact', head: true })
      .eq('event_id', selectedEventId)
      .eq('location_id', selectedLocationId)
      .neq('status', 'cancelled');

    setPosStats({
      totalToday: posCount ?? data?.length ?? 0,
      recent: data || [],
    });
  }, [selectedEventId, selectedLocationId]);

  useEffect(() => {
    loadPosHistory();
  }, [loadPosHistory]);

  const verifyQrWithFallback = useCallback(async (tokenValue, eventId) => {
    try {
      const { data } = await functionsApi.post('/verify-family-qr', {
        token: tokenValue,
        event_id: eventId,
      });
      return data;
    } catch (edgeErr) {
      if (edgeErr?.status === 404 || edgeErr?.isNetworkError) {
        const { data, error } = await supabase.rpc('verify_family_qr', {
          p_token: String(tokenValue),
          p_event_id: String(eventId),
        });
        if (error) throw error;
        return data;
      }
      throw edgeErr;
    }
  }, []);

  const checkinWithFallback = useCallback(async (payload) => {
    try {
      const { data } = await functionsApi.post('/checkin', payload);
      return data;
    } catch (edgeErr) {
      if (edgeErr?.status === 404 || edgeErr?.isNetworkError) {
        const { data, error } = await supabase.rpc('perform_guardian_checkin', {
          p_event_id: payload.event_id,
          p_location_id: payload.location_id,
          p_token: String(payload.token),
          p_guardian_ids: payload.guardian_ids,
          p_method: payload.method,
          p_override: Boolean(payload.override),
          p_override_reason: payload.override_reason,
        });
        if (error) throw error;
        if (data && data.ok === false) {
          const err = new Error(data.message || 'Check-in ditolak server');
          err.code = data.code;
          throw err;
        }
        return data;
      }
      throw edgeErr;
    }
  }, []);

  // Verify token against backend Edge Function (with atomic RPC fallback)
  const handleVerifyToken = useCallback(
    async (rawToken, methodSource = 'usb_scanner') => {
      const cleaned = String(rawToken || '').trim();
      if (!cleaned) return;

      if (!isOnline) {
        playErrorSound(soundOn);
        setScanError({
          code: 'OFFLINE',
          message: 'Koneksi internet terputus. Transaksi scanner dihentikan sementara.',
        });
        return;
      }

      if (!selectedEventId || !selectedLocationId) {
        toast.warning('Pilih Acara & Pos', 'Tentukan acara dan pos registrasi terlebih dahulu.');
        return;
      }

      // Debounce identical camera scans within 2.5s
      const now = Date.now();
      if (
        methodSource === 'camera' &&
        lastScannedRef.current.token === cleaned &&
        now - lastScannedRef.current.time < 2500
      ) {
        return;
      }
      lastScannedRef.current = { token: cleaned, time: now };

      setVerifying(true);
      setScanError(null);
      setCheckinResults(null);
      setVerifiedData(null);
      setSelectedGuardians([]);
      setUseOverride(false);
      setOverrideReason('');

      try {
        const data = await verifyQrWithFallback(cleaned, selectedEventId);

        if (!data.valid) {
          playErrorSound(soundOn);
          setScanError({ code: data.code, message: data.message });
          return;
        }

        playScanValidSound(soundOn);
        setActiveToken(cleaned);
        setVerifiedData({ ...data, detectedMethod: methodSource });

        // Do NOT auto-check-in; let operator deliberately choose attending guardians per PRD 1 & 12
      } catch (err) {
        playErrorSound(soundOn);
        setScanError({
          code: err.code || 'NETWORK_ERROR',
          message: err.message || 'Gagal menghubungi server verifikasi',
        });
      } finally {
        setVerifying(false);
      }
    },
    [isOnline, selectedEventId, selectedLocationId, soundOn, verifyQrWithFallback]
  );

  // Global USB / Bluetooth Keyboard HID Scanner Listener
  useEffect(() => {
    const onKeyDown = (e) => {
      // Ignore if typing inside an input/textarea/select
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (['input', 'textarea', 'select'].includes(tag)) return;

      const now = Date.now();
      if (now - hidBufferRef.current.lastKeyTime > 120) {
        hidBufferRef.current.text = '';
      }
      hidBufferRef.current.lastKeyTime = now;

      if (e.key === 'Enter') {
        const captured = hidBufferRef.current.text.trim();
        hidBufferRef.current.text = '';
        if (captured.length >= 12) {
          handleVerifyToken(captured, 'usb_scanner');
        }
      } else if (e.key.length === 1) {
        hidBufferRef.current.text += e.key;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleVerifyToken]);

  // Camera Scanner lifecycle
  const stopCamera = useCallback(async () => {
    if (qrInstanceRef.current) {
      try {
        if (qrInstanceRef.current.isScanning) {
          await qrInstanceRef.current.stop();
        }
        await qrInstanceRef.current.clear();
      } catch {
        // ignore cleanup errors
      }
      qrInstanceRef.current = null;
    }
    setCameraRunning(false);
  }, []);

  const startCamera = async () => {
    setCameraError('');
    try {
      await stopCamera();
      const scanner = new Html5Qrcode('qr-reader-region');
      qrInstanceRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          handleVerifyToken(decodedText, 'camera');
        },
        () => {}
      );
      setCameraRunning(true);
    } catch (err) {
      setCameraError(
        err?.message ||
          'Kamera tidak tersedia atau izin kamera ditolak. Gunakan mode USB/Bluetooth atau input manual.'
      );
      setCameraRunning(false);
    }
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const toggleGuardianSelection = (guardian) => {
    if (guardian.already_checked_in || !guardian.is_eligible || !guardian.is_active) return;
    setSelectedGuardians((prev) =>
      prev.includes(guardian.id)
        ? prev.filter((id) => id !== guardian.id)
        : [...prev, guardian.id]
    );
  };

  const handleConfirmCheckin = async () => {
    if (!isOnline) {
      toast.error('Offline', 'Tidak dapat melakukan check-in saat offline.');
      return;
    }
    if (selectedGuardians.length === 0) {
      toast.warning('Belum ada wali dipilih', 'Centang minimal satu wali yang benar-benar hadir.');
      return;
    }

    setCheckingIn(true);
    try {
      const data = await checkinWithFallback({
        event_id: selectedEventId,
        location_id: selectedLocationId,
        token: activeToken,
        guardian_ids: selectedGuardians,
        method: verifiedData?.detectedMethod || (scanMode === 'camera' ? 'camera' : 'usb_scanner'),
        override: useOverride,
        override_reason: useOverride ? overrideReason : null,
      });

      setCheckinResults(data);

      const newCheckins = data?.summary?.checked_in || 0;
      const duplicates = data?.summary?.already_checked_in || 0;

      if (newCheckins > 0) {
        playCheckinSuccessSound(soundOn);
        toast.success(
          'Check-in Berhasil',
          `${newCheckins} wali dari ${data.family?.head_name} tercatat hadir.`
        );
      } else if (duplicates > 0) {
        playWarningSound(soundOn);
        toast.warning('Sudah Tercatat Hadir', 'Wali yang dipilih sudah pernah check-in sebelumnya.');
      } else {
        playErrorSound(soundOn);
      }

      // Refresh verification state to show updated timestamps
      const refreshed = await verifyQrWithFallback(activeToken, selectedEventId);
      if (refreshed?.valid) {
        setVerifiedData((prev) => ({ ...refreshed, detectedMethod: prev?.detectedMethod }));
      }
      setSelectedGuardians([]);
      loadPosHistory();
    } catch (err) {
      playErrorSound(soundOn);
      toast.error('Check-in Ditolak Server', err.message);
    } finally {
      setCheckingIn(false);
    }
  };

  const resetScanner = () => {
    setVerifiedData(null);
    setScanError(null);
    setCheckinResults(null);
    setSelectedGuardians([]);
    setManualToken('');
    setActiveToken('');
  };

  return (
    <div className="space-y-5">
      {/* Header & Pos Selection */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Scanner & Check-in Wali Santri
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pindai QR keluarga melalui Kamera HP atau Scanner USB/Bluetooth, lalu pilih individu wali yang hadir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={selectedEventId}
            onChange={(e) => {
              setSelectedEventId(e.target.value);
              resetScanner();
            }}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.code} — {ev.name} ({ev.status})
              </option>
            ))}
          </select>

          <select
            value={selectedLocationId}
            onChange={(e) => setSelectedLocationId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800"
          >
            {eventLocations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
              </option>
            ))}
          </select>

          <button
            onClick={() => setSoundOn((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-semibold ${
              soundOn
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800'
            }`}
            title="Suara Umpan Balik"
          >
            {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            Suara
          </button>
        </div>
      </div>

      {!isOnline && (
        <div className="flex items-center gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs font-semibold text-rose-800">
          <WifiOff className="h-5 w-5 shrink-0" />
          Transaksi scanner dihentikan karena perangkat sedang Offline. Hubungkan kembali ke internet untuk melanjutkan.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Scanner Input (Camera & USB/Manual) */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 text-xs dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setScanMode('usb');
                  stopCamera();
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 font-bold transition ${
                  scanMode === 'usb'
                    ? 'bg-white text-emerald-900 shadow-xs dark:bg-slate-900 dark:text-emerald-300'
                    : 'text-slate-500'
                }`}
              >
                <Keyboard className="h-4 w-4" />
                USB / Bluetooth HID
              </button>
              <button
                type="button"
                onClick={() => setScanMode('camera')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 font-bold transition ${
                  scanMode === 'camera'
                    ? 'bg-white text-emerald-900 shadow-xs dark:bg-slate-900 dark:text-emerald-300'
                    : 'text-slate-500'
                }`}
              >
                <Camera className="h-4 w-4" />
                Kamera HP
              </button>
            </div>

            {scanMode === 'camera' ? (
              <div className="space-y-3">
                <div
                  id="qr-reader-region"
                  className="min-h-[240px] overflow-hidden rounded-xl border border-slate-200 bg-slate-950/5 dark:border-slate-700"
                />
                {cameraError && (
                  <p className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                    {cameraError}
                  </p>
                )}
                <div className="flex gap-2">
                  {!cameraRunning ? (
                    <button
                      type="button"
                      onClick={startCamera}
                      disabled={!isOnline}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 py-2.5 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                    >
                      <Camera className="h-4 w-4" />
                      Aktifkan Kamera Scanner
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-700"
                    >
                      <CameraOff className="h-4 w-4" />
                      Matikan Kamera
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-center dark:border-emerald-900/60 dark:bg-emerald-950/30">
                  <QrCode className="mx-auto h-9 w-9 text-emerald-700 dark:text-emerald-400" />
                  <p className="mt-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    Scanner USB / Bluetooth Siap Menerima Input
                  </p>
                  <p className="mt-1 text-[11px] text-emerald-700/80 dark:text-emerald-300/70">
                    Arahkan scanner ke QR Code keluarga, atau tempel token di kolom bawah lalu tekan Enter.
                  </p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleVerifyToken(manualToken, 'usb_scanner');
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={manualToken}
                    onChange={(e) => setManualToken(e.target.value)}
                    placeholder="Tempel / ketik token QR keluarga..."
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs outline-none focus:border-emerald-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="submit"
                    disabled={verifying || !isOnline}
                    className="rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                  >
                    Cek QR
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Operator Pos Summary & History */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase">Total Check-in Pos Ini</p>
                <p className="text-2xl font-extrabold text-emerald-800 dark:text-emerald-400">
                  {posStats.totalToday} <span className="text-xs font-semibold text-slate-500">wali</span>
                </p>
              </div>
              <Clock className="h-6 w-6 text-amber-500" />
            </div>

            <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="text-[11px] font-bold text-slate-500 uppercase">Riwayat Scan Terakhir</p>
              {posStats.recent.length === 0 ? (
                <p className="text-xs text-slate-400">Belum ada scan pada pos ini.</p>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {posStats.recent.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/60"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold text-slate-900 dark:text-white">
                          {item.guardians?.full_name}
                        </p>
                        <p className="truncate text-[10px] text-slate-500">
                          {item.families?.family_code} · {item.families?.head_name}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatTimeWIB(item.checked_in_at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Family Verification & Individual Guardian Selection */}
        <div ref={resultPanelRef} className="lg:col-span-7">
          {verifying ? (
            <div className="flex h-full min-h-[360px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
              <Loader2 className="h-8 w-8 animate-spin text-emerald-700" />
              <p className="mt-3 text-sm font-semibold text-slate-600 dark:text-slate-300">
                Memvalidasi QR keluarga di server...
              </p>
            </div>
          ) : scanError ? (
            <div className="flex h-full min-h-[360px] flex-col items-center justify-center rounded-2xl border-2 border-rose-300 bg-rose-50/70 p-8 text-center dark:border-rose-900 dark:bg-rose-950/30">
              <XCircle className="h-14 w-14 text-rose-600" />
              <span className="mt-3 rounded-full bg-rose-100 px-3 py-1 font-mono text-xs font-bold text-rose-800">
                {scanError.code}
              </span>
              <h3 className="mt-2 text-lg font-extrabold text-rose-900 dark:text-rose-200">
                Scan Ditolak
              </h3>
              <p className="mt-1 max-w-md text-xs text-rose-700 dark:text-rose-300">
                {scanError.message}
              </p>
              <button
                onClick={resetScanner}
                className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-bold text-slate-800 shadow-xs hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Pindai QR Lain
              </button>
            </div>
          ) : verifiedData ? (
            <div className="space-y-4 rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm dark:border-emerald-900/60 dark:bg-slate-900">
              {/* Family Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      QR Valid
                    </span>
                    <span className="font-mono text-xs font-bold text-slate-500">
                      {verifiedData.family?.family_code}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-xl font-extrabold text-slate-900 dark:text-white">
                    {verifiedData.family?.head_name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {verifiedData.family?.region || '-'} · {verifiedData.family?.group_name || '-'}
                  </p>
                </div>
                <button
                  onClick={resetScanner}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>

              {/* Linked Students */}
              {verifiedData.students?.length > 0 && (
                <div className="rounded-xl bg-stone-50 p-3 dark:bg-slate-800/50">
                  <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-600 uppercase dark:text-slate-300">
                    <GraduationCap className="h-3.5 w-3.5 text-amber-600" />
                    Santri Terdaftar ({verifiedData.students.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {verifiedData.students.map((s) => (
                      <span
                        key={s.id}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        {s.full_name} · <span className="font-mono text-emerald-700">{s.nis}</span> ({s.class_name || '-'})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Schedule Warning / Super Admin Override */}
              {!verifiedData.schedule_valid && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div className="flex-1">
                      <p className="font-bold">Acara di Luar Jadwal Check-in atau Status Belum Dibuka</p>
                      <p className="mt-0.5 text-[11px]">
                        Status acara: <strong>{verifiedData.event?.status}</strong>. Check-in hanya diizinkan pada jadwal aktif.
                      </p>
                      {verifiedData.can_override && (
                        <div className="mt-2 space-y-2 border-t border-amber-200 pt-2">
                          <label className="flex items-center gap-2 font-bold">
                            <input
                              type="checkbox"
                              checked={useOverride}
                              onChange={(e) => setUseOverride(e.target.checked)}
                              className="h-4 w-4 accent-amber-600"
                            />
                            Aktifkan Override Super Admin
                          </label>
                          {useOverride && (
                            <input
                              type="text"
                              value={overrideReason}
                              onChange={(e) => setOverrideReason(e.target.value)}
                              placeholder="Alasan override (wajib dicatat di audit log)..."
                              className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Individual Guardian Selection (PRD Section 1 Core UX) */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    <Users className="h-4 w-4 text-emerald-700" />
                    Pilih Wali yang Benar-Benar Hadir:
                  </p>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                    Wali yang dipilih: {selectedGuardians.length} orang
                  </span>
                </div>

                <div className="space-y-2.5">
                  {(verifiedData.guardians || []).map((g) => {
                    const checked = selectedGuardians.includes(g.id);
                    const disabled = g.already_checked_in || !g.is_eligible || !g.is_active;

                    return (
                      <div
                        key={g.id}
                        onClick={() => toggleGuardianSelection(g)}
                        className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                          g.already_checked_in
                            ? 'cursor-default border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/20'
                            : !g.is_eligible || !g.is_active
                            ? 'cursor-not-allowed border-rose-200 bg-rose-50/40 opacity-75'
                            : checked
                            ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-600/20 dark:border-emerald-500 dark:bg-emerald-950/50'
                            : 'border-slate-200 bg-white hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={g.already_checked_in || checked}
                            disabled={disabled}
                            onChange={() => {}}
                            className="h-5 w-5 rounded accent-emerald-700"
                          />
                          <div>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">
                              {g.full_name}{' '}
                              <span className="font-normal text-slate-500">
                                ({formatRelation(g.relation_to_family)})
                              </span>
                            </p>
                            {g.already_checked_in ? (
                              <p className="mt-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                Sudah hadir · {formatDateTimeWIB(g.checked_in_at)} ({g.location_name || 'Pos'})
                              </p>
                            ) : !g.is_eligible ? (
                              <p className="mt-0.5 text-[11px] font-semibold text-rose-600">
                                Tidak terdaftar pada acara ini ({g.exclusion_reason || 'Dikecualikan'})
                              </p>
                            ) : !g.is_active ? (
                              <p className="mt-0.5 text-[11px] font-semibold text-rose-600">
                                Data wali nonaktif
                              </p>
                            ) : (
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                Belum hadir · Klik untuk memilih check-in
                              </p>
                            )}
                          </div>
                        </div>

                        {g.already_checked_in ? (
                          <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                            Sudah Hadir
                          </span>
                        ) : !g.is_eligible || !g.is_active ? (
                          <span className="shrink-0 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-700">
                            Ditolak
                          </span>
                        ) : checked ? (
                          <span className="shrink-0 rounded-full bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white">
                            Dipilih
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Action Button */}
              <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                <p className="text-[11px] text-slate-500">
                  Wali yang tidak dipilih tetap berstatus <strong>Belum Hadir</strong>.
                </p>
                <button
                  type="button"
                  onClick={handleConfirmCheckin}
                  disabled={
                    checkingIn ||
                    !isOnline ||
                    selectedGuardians.length === 0 ||
                    (!verifiedData.schedule_valid && !useOverride)
                  }
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {checkingIn ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Menyimpan Check-in...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-amber-300" />
                      Konfirmasi Check-in ({selectedGuardians.length} Wali)
                    </>
                  )}
                </button>
              </div>

              {/* Per-guardian server result */}
              {checkinResults?.results && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-800/50">
                  <p className="font-bold text-slate-800 dark:text-slate-200">
                    Hasil Transaksi Server (Atomik):
                  </p>
                  {checkinResults.results.map((r) => (
                    <div key={r.guardian_id} className="flex items-center justify-between">
                      <span className="font-semibold">{r.full_name}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          r.status === 'CHECKED_IN'
                            ? 'bg-emerald-100 text-emerald-800'
                            : r.status === 'ALREADY_CHECKED_IN'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {r.message}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-full min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/70 p-8 text-center dark:border-slate-800 dark:bg-slate-900/50">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <QrCode className="h-7 w-7" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Siap Memindai QR Keluarga
              </h3>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Setelah QR Code keluarga dipindai, daftar seluruh wali dalam keluarga akan tampil di sini agar Anda dapat memilih siapa yang hadir.
              </p>
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-amber-50 px-3.5 py-2 text-[11px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                Validasi ganda & kelayakan diproses langsung oleh server PostgreSQL secara atomik.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
