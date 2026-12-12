import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Roleweft · Tech jobs in India",
  description: "Explore tech jobs in India and see which skill connects you to more roles in your shortlist.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf8f1" },
    { media: "(prefers-color-scheme: dark)", color: "#101e1b" },
  ],
};

// runs before first paint: saved theme, else the system setting (no flash of the wrong theme)
const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("lumen:theme");if(!t)t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning className="h-full">
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="grain min-h-full">{children}</body>
    </html>
  );
}
