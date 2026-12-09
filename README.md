<div align="center">

# 🍬 Chiple — Frontend

**PWA para la preventa en la calle y el back-office de una distribuidora de insumos para kioscos**

Una mano en el celu · Sin señal igual vende · Escáner en el depósito

![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![TanStack Query](https://img.shields.io/badge/TanStack_Query-5-FF4154?style=for-the-badge&logo=reactquery&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-offline_ready-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-deploy-000000?style=for-the-badge&logo=vercel&logoColor=white)

</div>

---

## ✨ Dos apps en una

<table>
<tr>
<td width="50%" valign="top">

### 🖥️ `/admin` — Back-office
*Admin y Depósito · pensado para PC*

- Productos, precios, EAN y stock mínimo
- Ingreso de mercadería **con escáner** (escaneás → suma un bulto)
- Kardex en panel lateral
- Clientes y cartera por preventista
- Semáforo de stock 🟢 🟡 🔴 y alertas de reposición

</td>
<td width="50%" valign="top">

### 📱 `/preventa` — En la calle
*Preventista · mobile-first*

- Búsqueda instantánea + chips de categoría
- Botones grandes, navegación abajo, una mano
- "Mis clientes"
- Funciona sin señal y sincroniza al volver
- No descarga el back-office (code splitting)

</td>
</tr>
</table>

## 🧰 Stack

| Capa | Herramienta |
|---|---|
| UI | React 19 · Tailwind 4 · componentes estilo shadcn/ui (Radix) |
| Ruteo | React Router 7 |
| Datos | TanStack Query 5 |
| Formularios | React Hook Form + Zod 4 |
| Offline | vite-plugin-pwa · IndexedDB |
| Calidad | TypeScript strict · oxlint · Vitest + MSW |

## 🚀 Arrancar

**Requisitos:** Node 22+

```bash
npm install
cp .env.example .env.local      # apuntá VITE_API_URL a tu API

npm run dev:mock                # 🧪 con API simulada (no necesitás el back)
npm run dev                     # 🔌 contra la API real
```

### Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Vite en modo desarrollo |
| `npm run dev:mock` | Front + API simulada con catálogo de ejemplo (mismo contrato que la real) |
| `npm run build` | Build de producción + Service Worker |
| `npm run preview` | Sirve el build localmente |
| `npm test` | Vitest |
| `npm run lint` | oxlint |

## 🔐 Sesión

```mermaid
sequenceDiagram
    participant U as 📱 App
    participant DB as IndexedDB
    participant API as Chiple API
    U->>API: login
    API-->>U: access (15 min) + refresh
    U->>U: access en memoria
    U->>DB: refresh + usuario
    Note over U,API: Antes de vencer o ante un 401
    U->>API: refresh (Web Lock: uno solo entre pestañas)
    API-->>U: tokens nuevos (rotación)
    U-->>U: logout replicado entre pestañas (BroadcastChannel)
```

- `token_expired` → refrescar · `refresh_token_rotated` → releer el token guardado · `session_*` / `invalid_refresh_token` → login.
- Sin señal entra con el usuario cacheado.

## 🎨 Marca

| Token | Color |
|---|---|
| Primario "naranja caramelo" | ![#c2410c](https://img.shields.io/badge/-%23c2410c-c2410c?style=flat-square) |
| Stock OK | 🟢 success |
| Stock bajo | 🟡 warning |
| Sin stock | 🔴 destructive |

## ☁️ Deploy

Vercel. Cargá `VITE_API_URL` en **Settings → Environment Variables** y listo.

> ⚠️ Todo lo que empieza con `VITE_` queda **público** dentro del bundle. Claves privadas, solo en el back.

## 🗺️ Roadmap

- [x] Base, login y layouts por rol
- [x] Catálogo, clientes, stock e ingreso manual
- [ ] Pedidos + cola offline
- [ ] Corte de stock
- [ ] Remito en PDF A4 / 80 mm + compartir por WhatsApp
- [ ] Ingreso por foto de factura 📸

---

<div align="center">

Backend → repo **chiple-backend** · Hecho en Tucumán 🇦🇷 por **Lisandro**

</div>
