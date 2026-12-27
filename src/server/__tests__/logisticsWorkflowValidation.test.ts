import { describe, expect, it } from 'vitest';

import { logisticsDocumentActionSchema } from '../validation/fieldLogistics';

describe('Validasi workflow TTM/FPMP', () => {
  it('submit/approve/post tanpa alasan; reject/resetDraft wajib alasan', () => {
    expect(logisticsDocumentActionSchema.parse({ action: 'submit' }).action).toBe('submit');
    expect(logisticsDocumentActionSchema.parse({ action: 'approve' }).action).toBe('approve');
    expect(logisticsDocumentActionSchema.parse({ action: 'post' }).action).toBe('post');
    expect(() => logisticsDocumentActionSchema.parse({ action: 'reject' })).toThrow();
    expect(() => logisticsDocumentActionSchema.parse({ action: 'resetDraft' })).toThrow();
    expect(
      logisticsDocumentActionSchema.parse({ action: 'resetDraft', reason: 'Salah qty' }).reason,
    ).toBe('Salah qty');
  });
});
