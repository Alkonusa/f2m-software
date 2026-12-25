import { describe, expect, it } from 'vitest';

import { purchasingPoLinesQuerySchema } from '../validation/purchasingPo';

describe('purchasingPoLinesQuerySchema', () => {
  it('memberi default page=1 pageSize=10', () => {
    expect(purchasingPoLinesQuerySchema.parse({})).toEqual({ page: 1, pageSize: 10 });
  });

  it('menerima string query', () => {
    expect(purchasingPoLinesQuerySchema.parse({ page: '2', pageSize: '10' })).toEqual({
      page: 2,
      pageSize: 10,
    });
  });

  it('menolak pageSize 11 dan 0 serta page 0', () => {
    expect(() => purchasingPoLinesQuerySchema.parse({ pageSize: 11 })).toThrow();
    expect(() => purchasingPoLinesQuerySchema.parse({ pageSize: 0 })).toThrow();
    expect(() => purchasingPoLinesQuerySchema.parse({ page: 0 })).toThrow();
  });
});
