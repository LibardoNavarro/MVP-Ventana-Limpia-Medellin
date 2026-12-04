# AGENTS.md — Reglas de Ingeniería y Arquitectura de Ventana Limpia Medellín

## 1. Propósito del repositorio
MVP web desplegable en Vercel para el reto académico **"De los datos abiertos al MVP con IA"** (Medellín / UNAL). Responde cuándo y en qué zonas de Medellín conviene salir al aire libre combinando PM2.5, lluvia y radiación UV.

## 2. Reglas estrictas (no negociables)
1. **Cero cifras inventadas:** Todo promedio, porcentaje de reducción, nivel relativo, umbral o hallazgo mostrado en UI, API o documentación debe provenir de `scripts/analyze_air.py`, `scripts/analyze_safety.py`, `data/historical_summary.json`, `data/safety_summary.json`, `data/fallback.json` o respuestas reales en vivo de Open-Meteo. Prohibido usar datos mock o números estimados a mano.
2. **Consumo exclusivo desde el servidor:** El cliente (navegador) **nunca** llama directamente a APIs externas. Toda consulta pasa por los Route Handlers `src/app/api/air-status/route.ts` (caché 10 min) y `src/app/api/safety-status/route.ts` (caché 60 min + respaldo en `data/safety_summary.json`).
3. **Resiliencia obligatoria (modo respaldo):** Si Open-Meteo o MEData fallan, tardan demasiado o devuelven un payload inválido, los endpoints responden automáticamente `200 OK` usando `data/fallback.json` y `data/safety_summary.json` con indicador discreto en UI.
4. **Honestidad metodológica de fuentes y fechas de corte:**
   - Explicitar en UI y footer que `pm2_5`, `pm10` y `uv_index` en vivo provienen de Open-Meteo / CAMS Global (~40 km, homogéneo a escala Valle de Aburrá), mientras `temperature_2m`, `precipitation_probability` y `precipitation` sí tienen diferenciación por zona.
   - El contraste intraurbano real de PM2.5 proviene de la serie histórica oficial validada de SIATA (`2023-07-31` a `2024-07-31`, `calidad <= 2.5`).
   - La capa de seguridad peatonal proviene de MEData (`Hurto a persona 1-027-23-000011`, corte `2023-11-30`; `Víctimas en Incidentes viales 1-023-25-000360`, corte `2021-09-30`, licencia `CC BY-SA 4.0`) y se etiqueta siempre como **perfil histórico relativo, no alerta en tiempo real**.
5. **Seguridad y privacidad por diseño (Ley 1581 de 2012):**
   - No almacenar ni recolectar datos personales, ubicación GPS privada ni cookies de rastreo.
   - En seguridad ciudadana y vial, descartar en lectura todas las columnas personales o puntuales (`latitud`, `longitud`, `Direccion_incidente`, `Radicado`, `sexo`, `edad`, `barrio`, etc.), trabajar **exclusivamente con agregados por comuna/zona y franja horaria**, y aplicar **supresión obligatoria a todo conteo entre 1 y 4** (`< 5 (suprimido por privacidad)`).
   - Ninguna llave, token o secreto en el código ni en Git. `.env*` siempre en `.gitignore`.

## 3. Stack técnico
- **Framework:** Next.js (App Router) + React + TypeScript estricto (`strict: true`).
- **Estilos:** Tailwind CSS (diseño responsive mobile-first).
- **Gráficos:** Recharts (gráfico horario combinado PM2.5 + prob. de lluvia + tooltips accesibles) y heatmap SVG/CSS ligero de alta precisión.
- **Mapa:** Mapa vectorial interactivo basado en `data/comunas_medellin.geojson` (SVG proyectado WGS84 ligero, cero llaves de pago, 0 KB de SDK de mapas pesado y renderizado instantáneo en móvil/SSR, con selección de las 6 zonas + polígonos oficiales de las comunas de Medellín).
- **Pipeline de datos:** Python 3 estándar (`scripts/analyze_air.py`, cero dependencias externas).

## 4. Estructura de carpetas esperada
```text
.
├── BRIEF.md                      # Definición de producto (1 página)
├── AGENTS.md                     # Reglas, stack y convenciones
├── README.md                     # Documentación pública y guion de uso
├── scripts/
│   ├── analyze_air.py            # Descarga, perfilamiento y generación de JSON/GeoJSON ambientales
│   └── analyze_safety.py         # Descarga, limpieza Ley 1581 (supresión 1–4) y agregados MEData
├── data/
│   ├── historical_summary.json   # Resumen 90d Open-Meteo + 7 estaciones SIATA
│   ├── safety_summary.json       # Agregados por zona/franja de hurto caminando + peatones viales
│   ├── fallback.json             # Snapshot real 48 h para modo respaldo
│   └── comunas_medellin.geojson  # Polígonos simplificados de Medellín
└── src/
    ├── app/
    │   ├── layout.tsx            # Layout, tipografía y metadatos SEO
    │   ├── page.tsx              # Página principal (carga datos iniciales + Dashboard)
    │   ├── globals.css           # Estilos Tailwind
    │   └── api/
    │       ├── air-status/
    │       │   └── route.ts      # Route Handler clima/aire con caché 10 min y fallback
    │       └── safety-status/
    │           └── route.ts      # Route Handler seguridad peatonal con caché 60 min y respaldo
    ├── components/
    │   ├── DashboardClient.tsx   # Orquestador interactivo cliente
    │   ├── TodayTrafficLight.tsx # Funcionalidad 1: Semáforo de hoy + mejor ventana 24 h
    │   ├── ZoneComparison.tsx    # Funcionalidad 2: Mapa de comunas + gráfico horario 24 h
    │   ├── HistoricalInsights.tsx# Funcionalidad 3: Heatmap 90d/SIATA + calculadora PM2.5
    │   └── FooterSources.tsx     # Fuentes, licencias (CC BY 4.0) y fecha de corte
    └── lib/
        ├── air-metrics.ts        # Reglas ICA Colombia, OMS 2021, Ventana Score y ventanas 2 h
        ├── types.ts              # Contratos TypeScript estrictos
        └── data-loader.ts        # Lectura segura de JSON/GeoJSON del servidor
```

## 5. Verificación antes de entregar o desplegar
- Reproducir pipeline de datos: `python3 scripts/analyze_air.py`
- Verificar tipos y compilación de producción: `npm run lint && npm run build`
- Probar fallback real: simular URL externa inválida (vía variable `OPEN_METEO_BASE_OVERRIDE` solo en prueba local) y confirmar respuesta `200 OK` con `isFallback: true` y banner discreto en UI.
