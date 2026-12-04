import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Muévete Informado · Ventana Limpia Medellín — Seguridad peatonal, aire, lluvia y UV",
  description:
    "Explora por cuadrantes y franjas horarias qué tan seguro es caminar en Medellín y cruza PM2.5, lluvia y radiación UV en vivo con datos abiertos verificados (Open-Meteo, SIATA y MEData).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="min-h-screen antialiased selection:bg-emerald-200 selection:text-emerald-950">
        {children}
      </body>
    </html>
  );
}
