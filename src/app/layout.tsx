import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { SchemaBanner } from "@/components/shell/schema-banner";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";

// Self-hosted IBM Plex (SIL OFL, latin subset): builds must not depend on reaching Google Fonts.
const sans = localFont({ src: "./fonts/ibm-plex-sans-latin.woff2", weight: "100 700", variable: "--font-sans", display: "swap" });
const mono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-400-latin.woff2", weight: "400" },
    { path: "./fonts/ibm-plex-mono-500-latin.woff2", weight: "500" },
    { path: "./fonts/ibm-plex-mono-600-latin.woff2", weight: "600" },
  ],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Autoworx Migrator", template: "%s · Autoworx Migrator" },
  description: "Bulk import legacy shop data into Autoworx.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow-overlay"
        >
          Skip to content
        </a>
        <ToastProvider>
          <div className="flex min-h-dvh">
            <Sidebar />
            <div className="flex min-w-0 flex-1 flex-col">
              <Topbar />
              <SchemaBanner />
              <main id="main" className="flex-1">
                {children}
              </main>
            </div>
          </div>
        </ToastProvider>
      </body>
    </html>
  );
}
