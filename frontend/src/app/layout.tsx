import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Simón Movilidad — Fleet Monitor',
  description: 'Sistema de monitoreo IoT para flotas vehiculares en tiempo real.',
  themeColor: '#0F1117',
};

interface RootLayoutProps {
  children: React.ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="es" style={{ colorScheme: 'dark' }}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body>{children}</body>
    </html>
  );
}
