import type { Metadata } from "next";
import "./globals.css";
import WebSocketInitializer from "@/components/WebSocketInitializer";
import { AuthProvider } from "@/context/AuthContext";

const geistSans = { variable: "font-sans" };
const geistMono = { variable: "font-mono" };

export const metadata: Metadata = {
  title: "Aegis AI — Trading Intelligence & Paper Trading Platform",
  description:
    "Aegis AI Trading Intelligence: simulated multi-agent workflow, live market feeds, strategy backtesting, risk management, and paper trading.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`h-full antialiased ${geistSans.variable} ${geistMono.variable} font-sans`}
    >
      <body className="h-full" suppressHydrationWarning>
        <AuthProvider>
          <WebSocketInitializer />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
