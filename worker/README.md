# ALARCÓN SEGURIDAD — Cloudflare Workers + D1

Migración del sistema PHP/PostgreSQL original a un Worker de Cloudflare con base
de datos D1 (SQLite). Se conservan las **mismas URLs**, el mismo frontend
(`scripts/panel.js`, CSS, assets) y los **mismos tokens QR**, de modo que los
códigos ya impresos siguen funcionando.

La aplicación PHP original **no fue modificada** y sigue siendo el respaldo
seleccionable (ver [Volver a PostgreSQL](#volver-a-postgresql-respaldo)).

---

## 1. Estructura

```
worker/
├── wrangler.toml            # Configuración del Worker, binding D1 y cron
├── .dev.vars.example        # Secretos para desarrollo local
├── package.json
├── migrations/
│   └── 0001_init.sql        # Esquema D1 + usuario admin inicial
├── seeds/
│   └── reset.sql            # Limpia asistencias y su log
├── scripts/
│   └── export-pg.mjs        # Exporta PostgreSQL → SQL para D1
├── public/                  # Assets estáticos (CSS, JS, imágenes, manifest)
└── src/
    ├── index.js             # Enrutador + handler del cron
    ├── db.js                # Acceso D1 y guarda de modo (DB_MODE)
    ├── session.js           # Sesión sin estado (cookie firmada HMAC)
    ├── security.js          # Fuerza bruta, eventos, alertas, política de claves
    ├── qr.js                # Tokens QR HMAC + MD5 legado
    ├── maintenance.js       # Mantenimiento automático cada 5 días
    ├── import.js            # Lectura XLSX/CSV, detección y mapeo de columnas
    ├── import_store.js      # Almacenamiento temporal de importaciones en D1
    ├── templates.js         # Header, paneles y modales compartidos
    └── pages/               # Una página por cada app/*.php original
```

---

## 2. Desarrollo local

```bash
cd worker
npm install
cp .dev.vars.example .dev.vars      # ajusta SESSION_SECRET y SECRET_KEY
npx wrangler d1 migrations apply alarcon-db --local
npm run dev                        # http://localhost:8787
```

Usuario inicial creado por la migración: **LEMM / Lemm2024**.
Cámbialo antes de publicar (`app/admin_usuarios.php`).

---

## 3. Crear la base D1 en Cloudflare

1. Autentícate y crea la base:

   ```bash
   npx wrangler login
   npx wrangler d1 create alarcon-db
   ```

2. Copia el `database_id` que devuelve el comando y pégalo en
   `wrangler.toml` (sección `[[d1_databases]]`). Si hace falta, añade
   `account_id` bajo el comentario correspondiente.

3. Configura los secretos:

   ```bash
   npx wrangler secret put SESSION_SECRET   # cadena larga y aleatoria
   npx wrangler secret put SECRET_KEY       # ALARCON_SECURE_2024 (igual que PHP)
   ```

   `SECRET_KEY` **debe coincidir** con la del sistema PHP anterior si ya hay
   QR impresos: el token es `substr(hmac_sha256(id, SECRET_KEY), 0, 24)`.
   También se acepta el formato antiguo `md5(id . SECRET_KEY)`.

4. Aplica el esquema en remoto:

   ```bash
   npm run db:migrate:remote
   ```

---

## 4. Migrar los datos desde PostgreSQL

Los IDs de `asistencias` se conservan exactamente, porque el token QR es un
HMAC del ID.

1. Ten a mano las credenciales de PostgreSQL (las mismas del `.env` del
   proyecto PHP): `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS`.
   El script también lee el `.env` de la raíz del proyecto.

2. Exporta a SQL:

   ```bash
   cd worker
   npm run export:pg                 # genera worker/pg-to-d1.sql
   # o: node scripts/export-pg.mjs --out=pg-to-d1.sql
   ```

   El script usa `psql` y exporta `asistencias`, `asistencia_log`, `usuarios`,
   `security_events`, `security_alerts` y mantenimiento. Convierte las fechas a
   hora local, calcula `sync_epoch` y adapta los hashes bcrypt `$2y$` de PHP a
   `$2a$` (compatible con `bcryptjs`).

3. Aplica los datos a D1:

   ```bash
   npm run db:import:remote          # o db:import:local para probar en local
   ```

4. Verifica que los IDs y los QR coincidan:

   ```bash
   npx wrangler d1 execute alarcon-db --remote --command \
     "SELECT id, nombre, estado FROM asistencias ORDER BY id LIMIT 5"
   ```

---

## 5. Publicar

```bash
cd worker
npm run deploy
```

Configura el dominio (custom domain o workers.dev) en el panel de Cloudflare.
El cron `0 3 * * *` de `wrangler.toml` ejecuta el mantenimiento automático
(cada 5 días) sin intervención.

---

## 6. Volver a PostgreSQL (respaldo)

- La aplicación PHP/PostgreSQL original sigue intacta en el repositorio.
- El Worker solo opera en modo D1. Si se arranca con `DB_MODE=postgres`
  (u otro valor), responde **503** con un mensaje explícito en lugar de
  escribir en el destino equivocado:
  `DB_MODE=postgres: este Worker está configurado para Cloudflare D1...`
- Para volver atrás, apunta el tráfico al hosting PHP original y su base
  PostgreSQL. Ambos sistemas comparten el mismo `SECRET_KEY`, por lo que los
  QR son intercambiables.

---

## 7. Equivalencia de rutas

| Ruta PHP original             | Worker                          |
| ----------------------------- | ------------------------------- |
| `/index.php`                  | Login y autenticación           |
| `/app/control.php`            | Panel, sync, auditoría, export  |
| `/app/admin_usuarios.php`     | Gestión de analistas e import   |
| `/app/mapear_columnas.php`    | Mapeo de columnas               |
| `/app/procesar_mapeo.php`     | Confirmación del mapeo          |
| `/app/security_log.php`       | Eventos y alertas de seguridad  |
| `/app/health.php`             | Diagnóstico (`?format=json`)     |
| `/app/backup_db.php`          | Respaldo SQL de D1              |
| `/app/export_xlsx.php`        | Exportar asistencias a XLSX     |
| `/app/exportar_qrs.php`       | Hoja imprimible de QR           |

Los assets (`/Estilos/*`, `/scripts/*`, `/assets/*`, `/manifest.json`, `/sw.js`)
se sirven directamente desde `public/`.

---

## 8. Notas de implementación

- **Sesión sin estado**: cookie `ALARCONSID` firmada con HMAC-SHA256; el token
  CSRF viaja dentro de la sesión. No hay almacenamiento de sesiones en D1.
- **Importación asistida**: el Worker no tiene `$_SESSION`; el archivo leído se
  guarda temporalmente en las tablas `import_sessions` / `import_rows` y el
  informe en `import_reports` (se limpian solas a las 24 h).
- **Fechas**: `fecha_registro` y `fecha_actualizacion` se guardan en hora local
  (`APP_TIMEZONE`, por defecto `America/Caracas`). `sync_epoch` (epoch UTC)
  alimenta el polling incremental de `panel.js`.
- **Respaldo**: `/app/backup_db.php` genera un volcado SQL portable de D1
  (esquema + datos) en lugar de invocar `pg_dump`.
- **Seguridad**: encabezados CSP/HSTS, honeypot, bloqueo por fuerza bruta,
  límite de marcados por minuto, eventos y alertas, roles `admin` /
  `analista` / `stack`.
