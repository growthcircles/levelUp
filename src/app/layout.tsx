import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LevelUp by Gameplan",
  description: "Daily microlearning with verified application.",
  manifest: "/manifest.webmanifest",
  applicationName: "LevelUp",
  // Full screen when installed. `black-translucent` lets the app paint under the
  // status bar on iOS, which is what makes it look native rather than like a web
  // page in a frame. The layout compensates with safe-area padding.
  appleWebApp: {
    capable: true,
    title: "LevelUp",
    statusBarStyle: "black-translucent",
  },
  formatDetection: {
    telephone: false,
    address: false,
    email: false,
  },
  icons: {
    icon: [{ url: "/brand/favicon-64.png", sizes: "64x64", type: "image/png" }],
    apple: "/brand/apple-touch-icon.png",
  },
  other: {
    // Next emits `mobile-web-app-capable` from appleWebApp.capable, but iOS
    // Safari still reads the Apple-prefixed name for home-screen launch. Both
    // are present on purpose: the Apple one is not emitted by Next any more
    // because Apple deprecated it, and older iOS still needs it.
    "apple-mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  // Draw under the notch and the home indicator, then pad with env() in CSS.
  viewportFit: "cover",
  themeColor: "#0e8386",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}