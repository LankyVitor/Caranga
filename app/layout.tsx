import "./globals.css";
import type { Metadata, Viewport } from "next";
import { AuthProvider } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Caranguejo do Messias — Sistema de Gestão de Estoque",
  description: "Caranguejo do Messias: sistema de gestão de estoque, mercadorias, saídas e clientes.",
  applicationName: "Caranguejo do Messias",
  appleWebApp: { capable: true, title: "Caranguejo do Messias", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#17213D" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
