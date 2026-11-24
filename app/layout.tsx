import type { Metadata } from "next";

import "./globals.css";

import { Inter } from "next/font/google";
import { cn } from "@/lib/utils";
import { Toaster } from "@/components/ui/sonner";

const inter = Inter({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = {
  title: "ClinicQ - Smart Clinic & Queue Management",
  description: "Modern smart clinic queue management and appointment booking portal.",
  icons: {
    icon: [
      { url: "/clinicq-logo.jpg?v=2", type: "image/jpeg" },
    ],
    shortcut: "/clinicq-logo.jpg?v=2",
    apple: "/clinicq-logo.jpg?v=2",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={cn("font-sans", inter.variable)}>
      <body
        className={`${inter.variable} font-sans antialiased`}
      >
        {children}
        <Toaster position="bottom-right" richColors />
      </body>
    </html>
  );
}
