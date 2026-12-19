import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';

import { ToastProvider } from '@/components/ui/toast';

import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: {
    default: 'F2M — Schedule MOS & Cash Flow',
    template: '%s | F2M Schedule MOS & Cash Flow',
  },
  description:
    'Aplikasi manajemen jadwal MOS dan arus kas proyek multi-proyek: kontrak, pengadaan multi-PO, termin pembayaran, cash flow bulanan, dan tutup periode.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="id" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-slate-50 text-slate-900">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
