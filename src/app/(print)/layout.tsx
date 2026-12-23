import type { ReactNode } from 'react';

import '@/components/print/print.css';

export const metadata = {
  robots: { index: false, follow: false },
};

/** Layout polos khusus halaman cetak: tanpa sidebar maupun header aplikasi. */
export default function PrintLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-screen bg-slate-200 print:bg-white">{children}</div>;
}
