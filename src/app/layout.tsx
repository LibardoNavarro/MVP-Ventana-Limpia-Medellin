import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ventana Limpia Medellín — Aire, lluvia y UV hora a hora",
  description:
    "Descubre a qué hora y en qué zona de Medellín conviene salir a caminar, entrenar o moverse al aire libre combinando PM2.5, probabilidad de lluvia y radiación UV con datos abiertos verificados.",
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
