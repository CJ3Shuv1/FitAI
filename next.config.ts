import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: path.join(__dirname),
  },
  // Nur für `npm run dev`: Next liefert seine Skripte sonst ausschließlich an
  // „localhost“ aus. Öffnet man den Dev-Server vom Handy über die WLAN-Adresse
  // (192.168.…:3010) oder über 127.0.0.1, wird die Seite angezeigt, aber
  // nichts ist klickbar. Auf Vercel spielt das keine Rolle.
  allowedDevOrigins: ["127.0.0.1", "192.168.*.*", "10.*.*.*"],
};

export default nextConfig;
