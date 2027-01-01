import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { TRPCProvider } from '@/trpc/client';
import { ThemeProvider } from '@/components/theme/theme-provider';
import { ACCENTS, ACCENT_STORAGE_KEY } from '@/lib/settings/settings-shared';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Personal Suite',
  description: 'Personal productivity and financial suite',
};

// Runs before the first paint: reads one localStorage key and sets one attribute, so the saved
// accent shows without a flash of the default. Nothing from the user is written into the HTML.
const accentScript = `try{var a=localStorage.getItem(${JSON.stringify(ACCENT_STORAGE_KEY)});if(${JSON.stringify(ACCENTS)}.indexOf(a)>-1)document.documentElement.setAttribute('data-accent',a)}catch(e){}`;

// cover lets the bottom nav use the phone's safe-area inset
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: accentScript }} />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} font-sans antialiased`}>
        <ThemeProvider>
          <TRPCProvider>{children}</TRPCProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
