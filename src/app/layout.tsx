import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PhishLens — افحص الإيميل قبل ما تثق فيه",
  description: "الصق أي إيميل وشوف إذا كان احتيال. الفحص كله على جهازك وما بنفتح أي رابط.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
