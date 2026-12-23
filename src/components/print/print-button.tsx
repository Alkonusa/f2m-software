'use client';

import { Printer } from 'lucide-react';

import { Button, type ButtonProps } from '@/components/ui/button';

/**
 * Tombol pembuka jendela cetak. Halaman cetak dirender server-side di route
 * `/print/...`, sehingga RBAC tetap ditegakkan di sana (bukan hanya tombol).
 */
export function PrintButton({
  href,
  label = 'Cetak',
  ...props
}: { href: string; label?: string } & Omit<ButtonProps, 'onClick' | 'children'>) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      leadingIcon={<Printer aria-hidden className="size-4" />}
      onClick={() => window.open(href, '_blank', 'noopener,noreferrer')}
      {...props}
    >
      {label}
    </Button>
  );
}
