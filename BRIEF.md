# Ventana Limpia Medellín — Brief del MVP

## 1. Problema (en 1 frase)
Quienes caminan, entrenan o se mueven al aire libre en Medellín no tienen una herramienta rápida que cruce calidad del aire (PM2.5), lluvia, radiación UV y perfil histórico de seguridad peatonal por zona y franja horaria para decidir **a qué hora exacta salir hoy**.

## 2. Usuario objetivo y decisión concreta
- **Usuario objetivo:** Ciudadanos que caminan al trabajo, estudiantes universitarios (UNAL, UdeA, ITM, EAFIT) y deportistas/ciclistas aficionados en Medellín.
- **Decisión concreta que resuelve:** Elegir **en menos de 10 segundos** la franja horaria más favorable de las próximas 24 horas en su sector de Medellín, equilibrando contaminación por PM2.5, aguaceros, radiación UV y nivel relativo histórico de seguridad al caminar.

## 3. Funcionalidades del MVP (exactamente 3)
1. **Vista principal — "Semáforo de hoy" y seguridad para caminar:**
   - Muestra el estado actual (semáforo Verde / Amarillo / Rojo según ICA Colombia + guía OMS 2021), destaca la **mejor ventana continua de 2 horas en 24 h** con alternador **`Aire + Clima + Seguridad`** vs. **`Solo Aire + Clima`**, e integra la tarjeta de **Seguridad para caminar** por zona y franja horaria (riesgo relativo Bajo/Medio/Alto, hurto caminando, siniestralidad vial peatonal y cortes explícitos de MEData).
2. **Detalle comparativo — Mapa ligero de Medellín + curva horaria 24 h:**
   - Mapa vectorial interactivo sobre los polígonos reales de las 16 comunas urbanas de Medellín con las **6 zonas seleccionables** (*Aranjuez/Norte, Centro/La Candelaria, Robledo/Fac. de Minas, Laureles/Estadio, Belén, El Poblado*) junto al gráfico combinado de 24 h (`PM2.5` + `probabilidad de lluvia` + marca de `UV` y temperatura).
3. **Factor sorpresa / Hallazgo — "Lo que revelan los últimos 90 días":**
   - Bloque interactivo con **heatmap hora (`00`–`23h`) × zona/estación** (Score 90 días, lluvia 90 días y PM2.5 real en 7 estaciones SIATA) + **calculadora rápida de exposición**: mueve tu salida de `X h` a `Y h` para ver el ahorro exacto `Z %` en PM2.5.

## 4. Qué dato exacto alimenta cada pantalla
| Pantalla / Bloque | Fuente y artefacto exacto | Campos consumidos |
| :--- | :--- | :--- |
| **Semáforo + Seguridad peatonal** | `GET /api/air-status` (Open-Meteo + `data/fallback.json`) y `GET /api/safety-status` (`data/safety_summary.json` de MEData `1-027-23-000011` y `1-023-25-000360`) | `pm2_5`, `uv_index`, `precipitation_probability`, `temperature_2m`, `outdoor_score`, `combined_risk`, `hurto_caminata`, `vial_peaton` (agregados por comuna/franja con supresión `1–4`) |
| **Mapa + detalle 6 zonas** | `data/comunas_medellin.geojson` (capa `Limite_Comuna_Corregimiento`) + `GET /api/air-status` | Polígonos simplificados de comunas + serie horaria 24 h por zona |
| **Últimos 90 días + calculadora** | `data/historical_summary.json` (`scripts/analyze_air.py` sobre Open-Meteo 90d + SIATA 1 año validado) | `hourly_90d`, `zones_90d[].hourly`, `day_of_week_90d`, `siata_medellin.stations[].hourly_pm2_5` |

## 5. Hallazgo principal (cifras verificadas)
- **Aire limpio vs. lluvia:** mover una salida de **06:00** a **13:00** reduce el PM2.5 en **47.5%** (Open-Meteo 90d; **-64.4%** frente a las 20:00) y en estaciones SIATA pasar de **09:00** a **17:00** recorta el PM2.5 en **52.0%**, con una brecha territorial de **-36.4%** entre Villahermosa (`17.04 µg/m³`) y Tráfico Centro (`26.81 µg/m³`). Sin embargo, a las **16:00** la lluvia llega al **73.2%**.
- **Choque cruzado Aire vs. Seguridad peatonal:** la hora de aire más limpio en SIATA (**17:00**) coincide con el ascenso de incidentes en vía: registra **`+6.5%` más hurtos caminando** (`2,287` vs. `2,148`) y **`+77.7%` más peatones lesionados** (`423` vs. `238`) que las **09:00** (mejor hora combinada Open-Meteo). Además, el pico de hurto caminando (**20:00**, `2,836` casos) coincide con el pico nocturno de PM2.5 (`16.03 µg/m³`).

## 6. Alcance futuro (Versión 2)
- Alertas push/WhatsApp cuando coincidan buena calidad del aire, baja lluvia y franja peatonal favorable.
- Cuentas de usuario con perfil de sensibilidad respiratoria y rutas sugeridas evitando corredores de alta exposición.
- Ingesta en vivo de SIATA y MEData en caso de habilitarse APIs operacionales estables.
