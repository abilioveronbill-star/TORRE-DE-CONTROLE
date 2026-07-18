import type {Metadata} from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css'; // Global styles

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Displan - Torre de Controle de Frota',
  description: 'Sistema completo e em tempo real para monitoramento de viagens, gerenciamento de frota, gestão de motoristas e controle de operadores.',
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html lang="pt-BR" className={`${inter.variable} ${jetbrainsMono.variable} h-full`}>
      <body suppressHydrationWarning className="bg-[#f7f9fb] text-[#191c1e] antialiased min-h-screen font-sans">
        {children}
      </body>
    </html>
  );
}
