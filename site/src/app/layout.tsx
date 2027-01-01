import type { Metadata, Viewport } from "next";
import { Geist_Mono, Host_Grotesk, Inter } from "next/font/google";
import "./globals.css";

const display = Host_Grotesk({ variable: "--font-host", subsets: ["latin"] });
const text = Inter({ variable: "--font-inter", subsets: ["latin"], axes: ["opsz"] });
const code = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "TaskFlow: background jobs that survive crashes",
  description:
    "TaskFlow runs the slow work behind your app: emails, invoices, reports. It retries what fails and recovers what crashes, in any language.",
};

export const viewport: Viewport = { themeColor: "#000000" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable} ${code.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
