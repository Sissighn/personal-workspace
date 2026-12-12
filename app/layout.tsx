import type { Metadata } from "next";
import "./globals.css";

const appDescription = "A local-first macOS app for capturing thoughts, organizing tasks, and planning your day.";

export const metadata: Metadata = {
  title: "Personal Workspace",
  description: appDescription,
  applicationName: "Personal Workspace",
  keywords: ["Notion", "knowledge graph", "local-first", "TF-IDF", "personal knowledge management"],
  authors: [{ name: "Setayesh", url: "https://github.com/Sissighn" }],
  openGraph: {
    title: "Personal Workspace",
    description: appDescription,
    images: [{ url: "/personal-workspace-interface.png", width: 1440, height: 900, alt: "Personal Workspace day overview" }],
    type: "website",
  },
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}
