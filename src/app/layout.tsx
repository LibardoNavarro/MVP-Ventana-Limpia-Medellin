import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ventana Limpia Medellín — Atlas de aire, clima, UV y seguridad peatonal",
  description:
    "Atlas urbano interactivo de Medellín que integra PM2.5, lluvia y UV en vivo, 7 estaciones oficiales SIATA y perfil histórico de seguridad peatonal (hurto caminando + siniestralidad vial) por comuna y cuadrante.",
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
