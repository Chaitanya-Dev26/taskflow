import type { Metadata, Viewport } from "next";
import { Geist_Mono, Host_Grotesk, Inter } from "next/font/google";
import "./globals.css";

const display = Host_Grotesk({ variable: "--font-host", subsets: ["latin"] });
const text = Inter({ variable: "--font-inter", subsets: ["latin"], axes: ["opsz"] });
const code = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "TaskFlow: background jobs, done", template: "%s · TaskFlow" },
  description: "TaskFlow runs the payments, emails and reports behind your product. When a server goes down, your jobs still finish.",
};

export const viewport: Viewport = { themeColor: "#000000" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The attribute makes links to other pages open at the top at once, while links within a page still glide.
    <html lang="en" data-scroll-behavior="smooth" className={`${display.variable} ${text.variable} ${code.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
