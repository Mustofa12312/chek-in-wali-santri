import { describe, it, expect } from 'vitest';
import { fetchAllPages } from '@/utils/supabasePagination';

describe('fetchAllPages', () => {
  it('fetches multiple pages until chunk is smaller than pageSize', async () => {
    const dataset = Array.from({ length: 5 }, (_, i) => ({ id: i + 1 }));
    const result = await fetchAllPages(
      () => ({
        range: async (from, to) => ({
          data: dataset.slice(from, to + 1),
          error: null,
        }),
      }),
      2,
      10
    );
    expect(result).toHaveLength(5);
    expect(result.map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it('throws when Supabase query returns an error', async () => {
    await expect(
      fetchAllPages(
        () => ({
          range: async () => ({
            data: null,
            error: new Error('Database timeout'),
          }),
        }),
        10,
        5
      )
    ).rejects.toThrow('Database timeout');
  });
});
