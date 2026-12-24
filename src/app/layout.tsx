import type { Metadata } from "next";
import "./globals.css";
import "./studio.css";
export const metadata: Metadata = {
  title: "Netcozy Connect",
  description: "Connect with the right people, opportunities and listings.",
  robots: { index: false, follow: false },
  icons: { icon: "/netcozy-connect-logo.jpg" },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
