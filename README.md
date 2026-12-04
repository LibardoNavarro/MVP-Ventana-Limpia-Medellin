# Ventana Limpia Medellín

> **MVP web de datos abiertos** para el reto académico **"De los datos abiertos al MVP con IA"** (Medellín / Universidad Nacional de Colombia).

---

## Pregunta central

**¿A qué hora del día y en qué zonas de Medellín conviene más salir a caminar, hacer ejercicio o moverse al aire libre combinando PM2.5, lluvia, radiación UV y perfil histórico de seguridad peatonal, y cuánta exposición a contaminación se ahorra evitando las horas críticas?**

---

## Hallazgo principal (cifras 100 % verificables)

Todos los indicadores provienen de la ejecución reproducible de [scripts/analyze_air.py](scripts/analyze_air.py) y [scripts/analyze_safety.py](scripts/analyze_safety.py) sobre datos reales descargados de APIs públicas (cero datos inventados o mock):

- **Reducción de PM2.5 cambiando la hora de salida (últimos 90 días, Open-Meteo — `13,074` zona-horas):**
  - Pasar de la peor hora matutina (**06:00**, `10.85 µg/m³`) a la hora más limpia de la tarde (**13:00**, `5.70 µg/m³`) reduce la exposición a PM2.5 en un **47.5%**.
  - Frente al pico nocturno por inversión térmica (**20:00**, `16.03 µg/m³`, superando la guía 24 h OMS de `15 µg/m³`), salir a las **13:00** reduce la exposición en un **64.4%**.
- **Confirmación en tierra con la red oficial SIATA (`7` estaciones activas en Medellín, `57,278` registros horarios válidos):**
  - El pico matutino en superficie ocurre a las **09:00** (`28.71 µg/m³`) y el valle vespertino a las **17:00** (`13.77 µg/m³`) → **reducción exacta del 52.0% en PM2.5**.
- **Brecha intraurbana real entre sectores de Medellín (SIATA):**
  - **Estación Tráfico Centro** promedia **26.81 µg/m³** (`81.9%` de las horas superan la guía 24 h OMS) frente a **Villahermosa (EPM)** con **17.04 µg/m³** (`51.4%` > OMS) → **36.4% menos PM2.5** en la estación más limpia frente al corredor vial del Centro.
- **Hallazgo cruzado Aire limpio vs. Seguridad peatonal (MEData — `53,297` hurtos caminando + `6,015` peatones en incidentes viales):**
  - La hora con aire más limpio en estaciones SIATA (**17:00**, `-52.0%` PM2.5) choca con el ascenso de incidentes en vía: registra **`+6.5%` más hurtos caminando** (`2,287` vs. `2,148`) y **`+77.7%` más peatones lesionados/fallecidos** (`423` vs. `238`) que las **09:00** (mejor hora combinada aire+clima+UV en Open-Meteo).
  - La **Tarde (`12:00–17:59`)** concentra el **38.1%** de la siniestralidad peatonal de Medellín (pico a las **18:00**, `458` víctimas), mientras el pico de hurto caminando ocurre a las **20:00** (`2,836` casos) — coincidiendo exactamente con el pico nocturno de PM2.5 (`16.03 µg/m³`).
  - **Patrones diferenciados por zona:** **Robledo** mantiene riesgo relativo *Bajo* en las 4 franjas; **Laureles** (`62.0%`) y **El Poblado** (`59.9%`) concentran su hurto peatonal en Noche + Madrugada; **Centro / La Candelaria** concentra el mayor volumen diurno-comercial (`13,988` hurtos caminando y `1,338` peatones lesionados en 24m).
- **Tensión aire vs. lluvia (por qué importa cruzar todas las variables):**
  - Aunque la tarde limpia el aire, la probabilidad de lluvia escala hasta **73.2% a las 16:00** (Open-Meteo 90 días). Combinando PM2.5 + lluvia + UV (*Ventana Score*), la mejor franja promedio global de los últimos 90 días es **08:00–09:00** (`score 83.7–85.2/100`, lluvia `17.7%–17.8%`).
  - **Lluvia vespertina (`13:00–19:00`):** el día más lluvioso es **Viernes** (`65.5%` prob., `0.569 mm/h`) y la zona más lluviosa es **Robledo / Fac. de Minas** (`69.0%`) frente a **Aranjuez / Norte** (`54.2%`, brecha de `14.8` puntos porcentuales).
  - **Entre semana vs. fin de semana:** el PM2.5 baja en fin de semana tanto en Open-Meteo (`10.05` → `9.46 µg/m³`, `-5.9%`) como en SIATA (`20.65` → `19.26 µg/m³`, `-6.7%`).

---

## Fuentes de datos, licencias y fecha de corte

| Fuente | Endpoint público (sin API key) | Licencia | Ventana / fecha de corte | Rol en el MVP |
| :--- | :--- | :--- | :--- | :--- |
| **Open-Meteo Air Quality** *(CAMS Global)* | `https://air-quality-api.open-meteo.com/v1/air-quality` | **CC BY 4.0** | Últimos 90 días (`2026-09-04T00:00` a `2026-12-03T18:00`) + pronóstico en vivo 48 h | Serie en vivo + 90 días de `pm2_5`, `pm10` y `uv_index` (resolución CAMS ~40 km, escala Valle de Aburrá) |
| **Open-Meteo Weather Forecast** | `https://api.open-meteo.com/v1/forecast` | **CC BY 4.0** | Últimos 90 días (`2026-09-04T00:00` a `2026-12-03T18:00`) + pronóstico en vivo 48 h | Diferenciación real por zona de `temperature_2m`, `precipitation_probability` y `precipitation` |
| **SIATA — Red de Calidad del Aire (AMVA)** | `https://siata.gov.co/EntregaData1/Datos_SIATA_Aire_pm25.json` | Datos abiertos públicos AMVA / SIATA | Serie histórica oficial `2023-07-31 04:00` a `2024-07-31 04:00` (`Last-Modified: 2024-08-31`) | Contraste intraurbano real de PM2.5 entre las 7 estaciones activas de Medellín |
| **MEData — Hurto a persona** *(Sec. Seguridad)* | `https://medata.app.medellin.gov.co/sites/default/files/distribution/1-027-23-000011/hurto_a_persona.csv` | **CC BY-SA 4.0** | Rango `2003-01-01` a **`2023-11-30`** (ventana analizada: 24 meses `2021-12` a `2023-11`) | Pilar principal (70 %) de seguridad al caminar (`medio_transporte = Caminata`) por comuna y franja |
| **MEData — Víctimas en Incidentes viales** *(Sec. Movilidad)* | `https://medata.app.medellin.gov.co/sites/default/files/distribution/1-023-25-000360/Mede_Victimas_inci.csv` | **CC BY-SA 4.0** | Rango `2014-01-01` a **`2021-09-30`** (ventana analizada: 24 meses `2019-10` a `2021-09`) | Pilar complementario (30 %) de seguridad vial peatonal (`Condicion = Peatón`) por comuna y franja |
| **Límites Comunas de Medellín** | ArcGIS FeatureServer público `Limite_Comuna_Corregimiento` (capa DAP / GeoMedellín) | Datos públicos cartográficos | División político-administrativa vigente (16 comunas + 5 corregimientos) | Mapa vectorial interactivo liviano (`data/comunas_medellin.geojson`) |

> **Nota de honestidad metodológica:** el servidor directo de GeoMedellín (`www.medellin.gov.co/mapas/...`) devolvió `403 Forbidden` y los endpoints en tiempo real de SIATA (`/data/siata_app/Aire.json`) devolvieron `404`. Por eso el MVP usa **Open-Meteo** como fuente principal garantizada en vivo (con diferenciación espacial real en clima/lluvia y tendencia CAMS ~40 km en PM2.5/UV), complementada explícitamente con la serie histórica oficial validada de **SIATA** para la brecha intraurbana de PM2.5 y el FeatureServer público para los polígonos de comunas.

---

## Pipeline de limpieza y reproducibilidad

El script [scripts/analyze_air.py](scripts/analyze_air.py) usa **únicamente la biblioteca estándar de Python 3** (cero dependencias externas) y ejecuta cuatro pasos deterministas:

1. **Corte temporal estricto (sin fuga de pronóstico):** filtra los registros de Open-Meteo a `timestamp <= hora actual local (America/Bogota)` para el análisis histórico de 90 días (`13,074` zona-horas, `0.0%` de valores nulos) y separa las 48 horas actuales/futuras en [data/fallback.json](data/fallback.json).
2. **Depuración oficial de SIATA:** de `61,495` registros horarios de las 7 estaciones activas en Medellín, descarta **`2,214`** centinelas (`-9999`) y **`2,003`** lecturas con bandera de calidad `calidad > 2.5`, conservando **`57,278` registros válidos (`93.14%`)**.
3. **Clasificación normativa y puntaje compuesto:** etiqueta cada hora según el **ICA Colombia** (Resolución 2254 de 2017 del MADS) y la **Guía OMS 2021** (`≤ 5 µg/m³` anual, `≤ 15 µg/m³` 24 h), y calcula el *Ventana Score* (`0–100`) penalizando PM2.5 (hasta `50` pts), probabilidad de lluvia (hasta `30` pts) y radiación UV `> 6` (hasta `20` pts).
4. **Optimización cartográfica:** simplifica el GeoJSON de `3.44 MB` a **`23.7 KB`** (`-99.3%`) mediante Ramer-Douglas-Peucker (`ε = 0.0007°`), habilitando un mapa vectorial instantáneo en móvil sin SDKs pesados ni llaves de pago.
5. **Limpieza, privacidad Ley 1581 y nivel relativo de seguridad peatonal ([scripts/analyze_safety.py](scripts/analyze_safety.py)):**
   - En `Mede_Victimas_inci.csv`, depura **`812,474` filas vacías de relleno de Excel** sobre `1,048,317` líneas crudas para extraer `235,843` registros reales y filtrar `Condicion = Peatón`.
   - **Privacidad por diseño (Ley 1581 de 2012):** descarta en lectura todas las columnas sensibles o de granularidad individual (`latitud`, `longitud`, `Direccion_incidente`, `Radicado`, `sexo`, `edad`, `estado_civil`, `ocupacion`, `barrio`, etc.) y agrega exclusivamente por comuna y franja de 6 h (`Madrugada`, `Mañana`, `Tarde`, `Noche`).
   - **Regla de supresión `1–4`:** todo cruce o celda con entre `1` y `4` registros se reemplaza por `count: null` y `"< 5 (suprimido por privacidad)"` (`20` celdas horarias suprimidas y `0` fugas verificadas).
   - **Fórmula transparente de riesgo relativo (`Bajo` / `Medio` / `Alto`):** sobre las 24 celdas del MVP (`6 zonas × 4 franjas`), calcula `Índice = 0.70 × Percentil(Hurto caminata 24m) + 0.30 × Percentil(Peatones viales 24m)` y clasifica por terciles reales (`Bajo < P33.3`, `Medio P33.3–P66.6`, `Alto ≥ P66.7`). En el balance de mejor ventana 24 h combina `72% Ventana Score + 28% (100 - Índice relativo)`.

---

## Arquitectura y resiliencia

- **Framework:** Next.js `15.5.29` (App Router) + React 19 + TypeScript estricto + Tailwind CSS v4 + Recharts.
- **Consumo exclusivo desde servidor:** el navegador **nunca** consulta APIs externas directamente; todo pasa por `GET /api/air-status` ([src/app/api/air-status/route.ts](src/app/api/air-status/route.ts), caché 10 min) y `GET /api/safety-status` ([src/app/api/safety-status/route.ts](src/app/api/safety-status/route.ts), caché 60 min + respaldo local en [data/safety_summary.json](data/safety_summary.json)).
- **Modo respaldo automático:** si Open-Meteo o MEData fallan o expiran timeout, los endpoints responden `200 OK` usando [data/fallback.json](data/fallback.json) y [data/safety_summary.json](data/safety_summary.json) con indicador discreto en la interfaz.
- **Privacidad (Ley 1581 de 2012):** sin recolección de datos personales, sin GPS del navegador, sin cookies de rastreo y sin secretos en el código (`.env*` protegido en `.gitignore`).

---

## Cómo correrlo en local

### Requisitos
- **Node.js 20+** y `npm`
- **Python 3.10+** (solo si deseas regenerar los JSON/GeoJSON desde las APIs)

### Pasos
```bash
# 1. (Opcional) Regenerar todos los JSON y GeoJSON desde las APIs públicas
python3 scripts/analyze_air.py
python3 scripts/analyze_safety.py

# 2. Instalar dependencias de Node.js
npm install

# 3. Correr en desarrollo
npm run dev
# Abre http://localhost:3000

# 4. Verificar tipos, lint y compilación de producción
npx tsc --noEmit && npm run lint && npm run build
```

### Probar el modo respaldo (fallback) localmente
```bash
npm run build
OPEN_METEO_AQ_URL_OVERRIDE="https://invalid-endpoint.example.invalid/fail" npm run start
```
Al consultar `http://localhost:3000/api/air-status` verás `"isFallback": true` con HTTP `200 OK`, y en `http://localhost:3000` aparecerá el indicador discreto **"Modo respaldo activo"**.

---

## Cómo usamos la IA en este proyecto

Construimos el proyecto con **Antigravity** impulsado por **Gemini 4 Neon**, siguiendo un flujo estructurado por fases con validación humana obligatoria entre cada hito:

1. **Exploración y verificación empírica (Fase 1):** la IA ejecutó pruebas reales con `curl` desde terminal contra Open-Meteo, SIATA y GeoMedellín, descubriendo limitaciones críticas que no habrían sido visibles en papel (la grilla CAMS Global de ~40 km uniforme para PM2.5 en Medellín, el bloqueo `403` de GeoMedellín directo y la serie oficial histórica de SIATA con centinelas `-9999`).
2. **Ingeniería de datos reproducible (Fase 2):** la IA diseñó y ejecutó `scripts/analyze_air.py` sin dependencias externas para perfilar nulos, atípicos y banderas de calidad, calculando hallazgos exactos directamente desde los archivos descargados (regla estricta de cero cifras inventadas).
3. **Definición de producto y arquitectura (Fase 3):** consolidamos el alcance en [BRIEF.md](BRIEF.md) (1 página, exactamente 3 funcionalidades) y las reglas de ingeniería en [AGENTS.md](AGENTS.md) antes de escribir una sola línea de código web.
4. **Desarrollo full-stack y verificación automatizada (Fases 4 y 5):** la IA implementó el Route Handler con caché y fallback, el mapa SVG sobre GeoJSON simplificado, el gráfico 24 h, el heatmap interactivo y la calculadora de exposición; luego actualizó Next.js a `15.5.29` al detectar la alerta de seguridad `CVE-2025-66478`, validó `tsc`/`lint`/`build` en cero errores y probó en servidor real tanto el modo en vivo como el modo respaldo.

---

## Documentación relacionada
- [BRIEF.md](BRIEF.md) — Definición ejecutiva del MVP en 1 página.
- [AGENTS.md](AGENTS.md) — Reglas de ingeniería, stack y convenciones del repositorio.
