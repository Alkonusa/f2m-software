import { describe, expect, it } from 'vitest';

import { visibleNavigationFor } from '../app-navigation';

describe('visibleNavigationFor', () => {
  it('estimator hanya melihat Master Data dan Estimasi/Budget', () => {
    const groups = visibleNavigationFor('ESTIMATOR');

    expect(groups.map((group) => group.id)).toEqual(['estimation', 'master']);
    expect(groups.flatMap((group) => group.items.map((item) => item.href))).toEqual([
      '/estimasi/budget',
      '/master',
    ]);
  });

  it('admin tetap melihat grup F2M', () => {
    const groups = visibleNavigationFor('ADMIN');

    expect(groups.map((group) => group.id)).toContain('f2m');
  });
});
