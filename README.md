# Ignacio · nutrición y entrenamiento en una sola app

Web instalable (PWA) que une lo mejor de Cal AI, MyFitnessPal, Hevy y Diet SN 360:

- **Registro con IA (Cal AI):** foto del plato o descripción por voz/texto → alimentos, gramos, kcal y macros editables, con raciones y corrección por texto.
- **Registro clásico (MyFitnessPal):** base de alimentos genéricos, productos de marca de Open Food Facts (España), código de barras, recetas y comidas guardadas, añadido rápido, «igual que ayer», agua, pasos e importación del CSV de MyFitnessPal.
- **Entreno (Hevy):** rutinas, entreno en curso con anterior/kg/reps/RIR, tipos de serie, descanso por ejercicio, barra flotante, récords, historial, fichas de ejercicio con gráficas, estadísticas, calculadora de discos, series de calentamiento, cardio y deportes con kcal, programa con progresión automática e importación del CSV de Hevy.
- **Plan (Diet SN 360):** menú semanal automático según calorías, dieta, alergias y gustos, con cambio de plato o de alimento por equivalentes, lista de la compra y recordatorios.
- **Extra:** objetivo de calorías que se recalcula cada semana con tu peso real, peso objetivo con fecha estimada, informe semanal, medidas y fotos de progreso. Modo claro/oscuro automático.

Datos: en el móvil y, si entras con Google, sincronizados en Firebase (proyecto `ignacio-468ad`).

## 1. Publicar (GitHub Pages)

En el repositorio: **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save**. La app queda en `https://yokki21.github.io/Ignacio/`. En el móvil, ábrela con Chrome y **Añadir a pantalla de inicio**.

Al publicar cambios, sube `VERSION` en `sw.js` para que el móvil coja la versión nueva.

## 2. Servidor de IA y avisos (Cloudflare, gratis)

Lo necesita la foto con IA, la descripción por voz y los recordatorios con la app cerrada. Sin él, todo lo demás funciona.

**a) Clave de Gemini**
1. Entra en https://aistudio.google.com con tu cuenta de Google.
2. **Get API key → Create API key** y cópiala.

**b) Worker en Cloudflare**
1. Crea una cuenta gratuita en https://dash.cloudflare.com.
2. **Workers & Pages → Create → Create Worker** → nombre `ignacio-ai` → **Deploy**.
3. **Edit code** → borra lo que haya, pega el contenido de `worker/worker.js` → **Deploy**.
4. **Storage & Databases → KV → Create** → nombre `ignacio`.
5. En el worker: **Settings → Bindings → Add → KV namespace** → nombre de variable `IGN` → elige `ignacio`.
6. **Settings → Variables and Secrets → Add**:
   - `APP_TOKEN` (tipo *Secret*): inventa una contraseña larga. La pondrás en la app.
   - `GEMINI_API_KEY` (tipo *Secret*): la clave del paso a.
7. **Settings → Triggers → Cron Triggers → Add** → `*/5 * * * *`.
8. Copia la dirección del worker (algo como `https://ignacio-ai.tu-usuario.workers.dev`).

**c) En la app**
- **Perfil → Inteligencia artificial**: pega la dirección y la contraseña → *Guardar y probar*.
- **Perfil → Recordatorios**: actívalos → *Guardar y sincronizar*.

El servidor limita los análisis a 150 al día (variable opcional `DAILY_LIMIT`) para no salir nunca de la cuota gratuita. Ten en cuenta que, en el nivel gratuito de la API de Gemini, Google puede usar lo que envías para mejorar sus productos.

## 3. Importar tu historial

- **Hevy:** en Hevy, *Perfil → Ajustes → Exportar e importar datos → Exportar entrenos*. En Ignacio, *Perfil → Importar datos → Historial de Hevy*.
- **MyFitnessPal:** en la web de MyFitnessPal, *Ajustes → Exportar datos* (llega por correo un ZIP). Descomprímelo y elige los CSV de nutrición, mediciones y ejercicio en *Perfil → Importar datos → Historial de MyFitnessPal*. MyFitnessPal solo exporta totales por comida, no cada alimento.

## Probar en local

```bash
python3 -m http.server 8000   # y abre http://localhost:8000
```

## Estructura

```
index.html · css/app.css · sw.js · manifest.webmanifest · firebase-config.js
js/main.js                 arranque, navegación y botón +
js/core/                   datos (store, state), sincronización, interfaz
js/data/                   alimentos, ejercicios y valores iniciales
js/logic/                  nutrición y menús, entreno, rutinas, IA, importadores, recordatorios
js/views/                  hoy, comida, registro, entreno, progreso, perfil, onboarding
worker/worker.js           servidor de Cloudflare (Gemini + avisos push)
```
