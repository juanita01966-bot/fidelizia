import type { Metadata } from 'next';
import { B2BLandingPage } from '@/components/landing/B2BLandingPage';

export const metadata: Metadata = {
  title: 'Fidelizia | Tarjetas Digitales de Sellos en Google Wallet para Negocios en Armenia',
  description:
    'Convierte las visitas de diciembre en clientes fijos de enero. Tarjeta digital de sellos en Google Wallet y pantalla de inicio sin apps, con escáner POS antifraude GPS, push RFM y Review Gate.',
};

export default function HomePage() {
  return <B2BLandingPage />;
}
