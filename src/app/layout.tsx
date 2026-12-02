import type { Metadata, Viewport } from 'next';
import {
  Instrument_Serif,
  JetBrains_Mono,
  Plus_Jakarta_Sans,
} from 'next/font/google';
import './globals.css';
import { Toaster } from 'sonner';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

const instrumentSerif = Instrument_Serif({
  subsets: ['latin'],
  weight: ['400'],
  style: ['normal', 'italic'],
  variable: '--font-instrument-serif',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Fidelizia | Tarjetas Digitales de Sellos en Google Wallet',
  description:
    'Convierte las visitas en clientes fijos con tarjetas digitales de sellos en Google Wallet y pantalla de inicio sin descargar apps. Escáner POS antifraude GPS, Push RFM y Review Gate.',
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  themeColor: '#070606',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="es"
      className={`dark ${plusJakartaSans.variable} ${instrumentSerif.variable} ${jetbrainsMono.variable}`}
    >
      <body className="bg-background text-foreground min-h-screen antialiased flex flex-col selection:bg-champagne/30 selection:text-white">
        {children}
        <Toaster
          position="bottom-right"
          theme="dark"
          toastOptions={{
            style: {
              background: '#0e0c0b',
              border: '1px solid rgba(255, 248, 238, 0.1)',
              color: '#f4f4f5',
              boxShadow:
                '0 0 0 1px rgba(255,248,238,0.06), 0 12px 32px -8px rgba(0, 0, 0, 0.75)',
            },
          }}
        />
      </body>
    </html>
  );
}
