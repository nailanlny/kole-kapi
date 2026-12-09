import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'Kole-Kapi', description: "Your team's API collections in one place." };
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><a className="skip" href="#main">Skip to content</a>{children}</body></html>;
}
