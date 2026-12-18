import { describe, it, expect } from 'vitest';
import {
  formatPercent,
  formatRelation,
  formatRole,
  formatDateTimeWIB,
  getEventStatusMeta,
} from '@/utils/formatters';

describe('Indonesian formatters and PRD formulas', () => {
  it('computes percentage accurately per PRD formula', () => {
    expect(formatPercent(0, 0)).toBe('0%');
    expect(formatPercent(2500, 5000)).toBe('50%');
    expect(formatPercent(1, 3)).toBe('33.3%');
  });

  it('maps family relations and role labels cleanly', () => {
    expect(formatRelation('ayah')).toBe('Ayah');
    expect(formatRelation('ibu')).toBe('Ibu');
    expect(formatRole('super_admin')).toBe('Super Admin');
    expect(formatRole('event_admin')).toBe('Admin Acara');
    expect(formatRole('operator')).toBe('Operator Registrasi');
  });

  it('formats timestamps into WIB (Asia/Jakarta)', () => {
    const out = formatDateTimeWIB('2026-12-18T01:30:00.000Z');
    expect(out).toContain('WIB');
    expect(out).toContain('08.30');
  });

  it('returns status badge metadata for all lifecycle states', () => {
    for (const st of ['draft', 'scheduled', 'active', 'completed', 'cancelled']) {
      const meta = getEventStatusMeta(st);
      expect(meta.label).toBeTruthy();
      expect(meta.className).toBeTruthy();
    }
  });
});
