---
name: fidelizia-factory
description: >-
  Fábrica automatizada de sistemas de fidelización Fidelizia personalizados por cliente.
  Activar siempre que el usuario diga "proyecto de fidelizia", "programa fidelizia",
  "nuevo cliente fidelizia", "crea su fidelizia para [empresa]" o entregue datos
  (nombre, web, Instagram, rubro, premio) de un negocio para generar su sistema
  personalizado con branding real, tarjeta Apple/Google Wallet, dashboard y kit comercial.
---

# Fidelizia Factory — Generador de Sistemas de Fidelización Personalizados

Este procedimiento convierte los datos básicos de cualquier empresa (web, Instagram, nombre, rubro, ciudad y premio) en una instancia **100% personalizada y operativa** dentro de la plataforma multi-tenant Fidelizia (`c:\proyectos\fidelizia`), sin reescribir código React manualmente.

---

## Paso 1: Capturar o inferir el Brief del Negocio

Extrae del mensaje del usuario los siguientes campos (si falta alguno secundario, infiérelo del branding o del rubro sin frenar el flujo; solo pregunta si falta el nombre del negocio):

- **`name`**: Nombre comercial exacto (ej. `"Barbería El Rey"`).
- **`slug`**: Identificador URL limpio en minúsculas con guiones (ej. `"barberia-el-rey"`).
- **`vertical`**: Uno de los 9 rubros soportados en `src/lib/presets/business-verticals.ts`:
  `cafe` | `barbershop` | `beauty_spa` | `restaurant` | `fitness` | `retail` | `pets` | `automotive` | `custom`.
- **`sourceUrl`** *(opcional)*: Sitio web oficial o perfil de Instagram (`@usuario` / URL).
- **`location`**: Nombre de sede, dirección, ciudad y coordenadas aproximadas (`latitude`, `longitude`, `radiusMeters`).
- **`loyalty`**: `stampsNeeded` (ej. 6, 8 o 10), `rewardDescription` (premio principal), `milestones` opcionales y `loyaltyProgramMode` (`multi_tier` o `single_card`).

---

## Paso 2: Extraer Branding Real e Imágenes (Subagente `brand-extractor`)

- **Si el usuario entregó web o Instagram**:
  1. Invoca al subagente `brand-extractor` pidiéndole extraer:
     - Paleta hexadecimal real (`brandColor`, `secondaryColor`, gradiente oscuro/claro armónico).
     - Logo limpio en alta resolución.
     - 1–3 fotografías reales del negocio (ambiente, producto estrella o fachada).
     - Tono de voz y propuesta de valor del negocio.
  2. Guarda los archivos descargados dentro de `public/brands/<slug>/` (por ejemplo: `public/brands/<slug>/logo.png` y `public/brands/<slug>/cover.jpg`).
  3. Define `logoUrl` como `${NEXT_PUBLIC_APP_URL}/brands/<slug>/logo.png` (o la URL HTTPS pública del logo si ya está alojado en CDN/Supabase Storage).
- **Si el usuario NO entregó web ni Instagram**:
  - Usa los colores sugeridos por el usuario o el preset del rubro (`src/lib/presets/business-verticals.ts`).
  - Deja `logoUrl: null` para que `src/lib/wallet/wallet-image-renderer.ts` genere automáticamente el monograma de lujo (`logo.png`) y el banner (`hero.png` / `strip.png`) con emblema vectorial del rubro.

---

## Paso 3: Guardar Manifiesto de Marca y Aprovisionar en Supabase

1. Crea el archivo versionable `brands/<slug>.brand.json` (puedes guiarte por `brands/ejemplo-barberia.brand.json`) con toda la configuración del cliente: nombre, slug, vertical, colores, degradado, patrón (`guilloche | grid_matrix | brushed_titanium | luxury_filigree | carbon_fiber`), morfología (`orthogonal | chamfered | rounded | cutout`), sellos, recompensa, sede y horarios.
2. Ejecuta el script determinista de aprovisionamiento (en Windows siempre con `cmd /c`):
   ```powershell
   cmd /c "node scripts/provision-client.mjs --config brands/<slug>.brand.json --seed-demo-customer"
   ```
   - Si el entorno aún no tiene credenciales de Supabase configuradas o el usuario solo quiere previsualizar el manifiesto, ejecuta primero con `--dry-run`.
   - El script hace upsert del comercio en `merchants`, crea/actualiza su sede en `locations`, crea los operadores `admin` y `cashier` en `employees` con contraseñas y PINs cifrados con `bcryptjs`, y opcionalmente crea un cliente demo con su pase Wallet listo.
   - **Seguridad**: Nunca imprimas secretos del `.env.local`. Entrega al usuario únicamente las credenciales temporales del comercio recién creado (`username`, contraseña DSB y PIN POS) para que las cambie al ingresar.

---

## Paso 4: Verificación Visual y de Activos Wallet

Antes de entregar el proyecto al usuario, verifica:
1. Que el renderizador de tarjetas genere el banner sin errores:
   - Si el servidor local o Vercel está activo, valida `GET /api/v1/wallet/assets/<slug>/hero.png` (HTTP `200`, `image/png`, `1032×336`).
2. Que no haya errores de tipos si se modificó algún asset o archivo (`cmd /c "npx.cmd tsc --noEmit"`).
3. Recuerda al usuario (si está probando en `localhost`) que para que Google Wallet descargue `hero.png` y Apple Wallet registre teléfonos iOS debe usar la URL pública HTTPS de Vercel.

---

## Paso 5: Entregable Final + Kit Comercial (Opcional)

Entrega al usuario un resumen limpio con:
1. **Enlaces listos del cliente** (usando `NEXT_PUBLIC_APP_URL` o `http://localhost:3000`):
   - Registro de tarjeta del cliente: `/join/<slug>`
   - Reservas / citas del cliente: `/booking/<slug>`
   - Escáner POS para caja: `/scanner/<slug>`
   - Panel Administrativo (DSB): `/dsb`
   - Banner Wallet en vivo: `/api/v1/wallet/assets/<slug>/hero.png`
2. **Credenciales iniciales del comercio** (usuario admin, clave DSB y PIN de cajero/gerente).
3. **Kit de Marketing y Ventas** *(si el usuario lo pide o está preparando visita comercial)*: invoca a `super-estratega` o `deal-closer` para generar `brands/<slug>-kit-comercial.md` con:
   - Texto listo para hablador de mostrador / acrílico QR.
   - 5 campañas push para horas/días de baja demanda.
   - Guion de presentación presencial de 60 segundos y oferta de cierre.
