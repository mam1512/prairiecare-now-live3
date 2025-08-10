import './styles/globals.css';
export const metadata = { title: 'PrairieCare Now' };
export default function RootLayout({ children }) {
  return (<html lang="en"><body><div className="container"><div className="header"><img src="/logo.png" alt="PrairieCare Now" /><div className="brand">PrairieCare Now</div></div>{children}</div></body></html>);
}
