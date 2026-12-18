import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { QrCode, Lock, Mail, Eye, EyeOff, Loader2, ShieldCheck, ArrowRight } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';

const DEMO_ACCOUNTS = [
  { label: 'Super Admin', email: 'superadmin@milad2abad.id', pass: 'Milad2Abad#2026' },
  { label: 'Admin Acara', email: 'adminacara@milad2abad.id', pass: 'Milad2Abad#2026' },
  { label: 'Operator Pos', email: 'operator@milad2abad.id', pass: 'Milad2Abad#2026' },
];

export function LoginPage() {
  const { session, signIn, loading, error } = useAuthStore();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [localError, setLocalError] = useState('');

  if (session) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');
    if (!email.trim() || !password) {
      setLocalError('Email dan kata sandi wajib diisi.');
      return;
    }
    const res = await signIn(email, password);
    if (res.ok) {
      navigate('/dashboard', { replace: true });
    } else {
      setLocalError(res.error || 'Email atau kata sandi salah.');
    }
  };

  const fillDemo = (acc) => {
    setEmail(acc.email);
    setPassword(acc.pass);
    setLocalError('');
  };

  const isLocalDev =
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname);

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Left Hero Panel */}
      <div className="islamic-pattern relative hidden flex-col justify-between p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/40 bg-emerald-950/70 text-amber-300 shadow-lg">
            <QrCode className="h-6 w-6" />
          </div>
          <div>
            <p className="font-serif text-xl font-bold text-amber-300">Milad 2 Abad</p>
            <p className="text-xs text-emerald-200">Sistem Kehadiran Wali Santri</p>
          </div>
        </div>

        <div className="max-w-lg space-y-5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/10 px-3.5 py-1 text-xs font-semibold text-amber-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Portal Resmi Panitia & Petugas Registrasi
          </span>
          <h1 className="font-serif text-4xl leading-tight font-bold text-white">
            Manajemen Registrasi & Kehadiran Wali Santri Terpadu
          </h1>
          <p className="text-sm leading-relaxed text-emerald-100/90">
            Satu QR Code permanen per keluarga dengan pencatatan kehadiran akurat per individu wali santri. Terhubung secara real-time untuk seluruh pos registrasi.
          </p>

          <div className="grid grid-cols-3 gap-3 pt-4">
            <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 p-3.5">
              <p className="text-lg font-extrabold text-amber-300">1 QR</p>
              <p className="mt-0.5 text-[11px] text-emerald-100/80">Per Keluarga (256-bit)</p>
            </div>
            <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 p-3.5">
              <p className="text-lg font-extrabold text-amber-300">Atomik</p>
              <p className="mt-0.5 text-[11px] text-emerald-100/80">Anti Check-in Ganda</p>
            </div>
            <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 p-3.5">
              <p className="text-lg font-extrabold text-amber-300">Realtime</p>
              <p className="mt-0.5 text-[11px] text-emerald-100/80">Pantau Semua Pos</p>
            </div>
          </div>
        </div>

        <p className="text-xs text-emerald-200/70">
          © 2026 Panitia Milad 2 Abad · Tidak tersedia pendaftaran publik. Akun dibuat oleh Super Admin.
        </p>
      </div>

      {/* Right Login Form */}
      <div className="flex flex-col items-center justify-center bg-stone-50 px-6 py-12 dark:bg-slate-950">
        <div className="w-full max-w-md space-y-6">
          <div className="text-center lg:text-left">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-900 text-amber-300 shadow-md lg:hidden">
              <QrCode className="h-6 w-6" />
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Masuk ke Sistem
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Gunakan akun resmi yang diberikan oleh Super Admin panitia.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            {(localError || error) && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
                {localError || error}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Email Petugas
              </label>
              <div className="relative">
                <Mail className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@milad2abad.id"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-4 pl-10 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  autoComplete="email"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-10 pl-10 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-900 disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Memverifikasi...
                </>
              ) : (
                <>
                  Masuk Sekarang
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          {isLocalDev && (
            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-4 dark:border-amber-900/50 dark:bg-amber-950/20">
              <p className="text-[11px] font-bold tracking-wide text-amber-800 uppercase dark:text-amber-300">
                Akun Uji Lokal (Development)
              </p>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => fillDemo(acc)}
                    className="rounded-lg border border-amber-300/70 bg-white px-2.5 py-2 text-center text-[11px] font-semibold text-slate-800 transition hover:border-emerald-600 hover:bg-emerald-50 dark:border-amber-800 dark:bg-slate-900 dark:text-slate-200"
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
