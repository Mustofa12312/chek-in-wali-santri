/**
 * Formatters and timezone utilities (Asia/Jakarta per PRD 5.9).
 */

const TZ = import.meta.env.VITE_TIMEZONE || 'Asia/Jakarta';

/**
 * Format an ISO timestamp into WIB (Asia/Jakarta) date + time.
 */
export function formatDateTimeWIB(isoString, includeSeconds = false) {
  if (!isoString) return '-';
  try {
    const date = new Date(isoString);
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: TZ,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      ...(includeSeconds ? { second: '2-digit' } : {}),
      hour12: false,
    }).format(date) + ' WIB';
  } catch {
    return String(isoString);
  }
}

/**
 * Format a date-only string or timestamp into Indonesian date.
 */
export function formatDateWIB(value) {
  if (!value) return '-';
  try {
    const date = new Date(value);
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: TZ,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return String(value);
  }
}

/**
 * Format compact time (HH:mm WIB).
 */
export function formatTimeWIB(isoString) {
  if (!isoString) return '-';
  try {
    const date = new Date(isoString);
    return (
      new Intl.DateTimeFormat('id-ID', {
        timeZone: TZ,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(date) + ' WIB'
    );
  } catch {
    return String(isoString);
  }
}

/**
 * Format numbers with Indonesian thousand separator.
 */
export function formatNumber(num) {
  const n = Number(num ?? 0);
  return new Intl.NumberFormat('id-ID').format(Number.isFinite(n) ? n : 0);
}

/**
 * Format percentage cleanly.
 */
export function formatPercent(part, total) {
  if (!total || total <= 0) return '0%';
  const pct = (Number(part || 0) / Number(total)) * 100;
  return `${pct.toFixed(1).replace(/\.0$/, '')}%`;
}

/**
 * Relationship label in Indonesian.
 */
export function formatRelation(rel) {
  const map = {
    ayah: 'Ayah',
    ibu: 'Ibu',
    wali: 'Wali',
    saudara: 'Saudara',
  };
  return map[String(rel || '').toLowerCase()] || rel || 'Wali';
}

/**
 * Role label in Indonesian.
 */
export function formatRole(roleCode) {
  const map = {
    super_admin: 'Super Admin',
    event_admin: 'Admin Acara',
    operator: 'Operator Registrasi',
  };
  return map[roleCode] || roleCode || '-';
}

/**
 * Event status metadata (label + badge color classes).
 */
export function getEventStatusMeta(status) {
  const map = {
    draft: {
      label: 'Draft',
      className: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    },
    scheduled: {
      label: 'Terjadwal',
      className: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    },
    active: {
      label: 'Aktif / Dibuka',
      className: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    },
    completed: {
      label: 'Selesai',
      className: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
    },
    cancelled: {
      label: 'Dibatalkan',
      className: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    },
  };
  return map[status] || map.draft;
}
