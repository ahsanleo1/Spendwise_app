import './globals.css';
export const metadata = { title: 'Spendwise', description: 'Premium personal finance tracker' };
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#6D5DD3' };
export default function RootLayout({ children }) {
  return (<html lang="en"><body>{children}</body></html>);
}
