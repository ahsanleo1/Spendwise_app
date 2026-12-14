import './globals.css';
export const metadata = { title: 'Spendwise', description: 'Premium personal finance tracker', manifest: '/manifest.json', icons: { icon: '/icon-1024.png', apple: '/icon-1024.png' } };
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#07051A' };
export default function RootLayout({ children }) {
  return (<html lang="en"><body>{children}</body></html>);
}
