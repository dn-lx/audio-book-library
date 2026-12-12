import type { Metadata, Viewport } from "next";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/dm-sans";
import "./globals.css";
import "./styles/library.css";
import "./styles/reader.css";
import "./styles/player.css";
import "./styles/dialogs-and-forms.css";
import "./styles/responsive-wide.css";
import "./styles/responsive-phone.css";
import "./styles/responsive-phone-reader.css";
import "./styles/phone-player-and-accounts.css";
import "./styles/ebook-appearance.css";
import "./styles/quotes-and-editions.css";
import "./styles/focus-reading.css";
import "./styles/compact-reading-room.css";
import "./styles/reader-bar-and-sync.css";
import "./themes.css";
import { LookSync } from "../components/theme-picker";
export const metadata: Metadata = {
  title: "Pagechime · Read & Listen",
  description:
    "Your quiet corner for reading and listening. Follow the book, hear the words, and find your place.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/pagechime.svg", apple: "/icons/icon-192.png" },
  appleWebApp: { capable: true, title: "Pagechime", statusBarStyle: "default" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
  viewportFit: "cover",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-look="shelf" suppressHydrationWarning>
      <body>
        <LookSync />
        {children}
      </body>
    </html>
  );
}
