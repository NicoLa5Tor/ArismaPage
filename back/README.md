# NorPress: backend Quarkus

Trabajo en curso para el panel administrativo. **No desplegar ni utilizar para ventas:** faltan las pruebas integrales de imágenes y panel, la migración de medios. La tienda pública continúa dependiendo de Medusa.

El esquema PostgreSQL es independiente de Medusa y WooCommerce.

Arquitectura modular y hexagonal: cada módulo (`catalog`, `sales`, `customers`, `quotes`, `inventory`, `promotions`, `reporting`, `identity`, `media`) tiene `domain` (reglas puras, sin frameworks), `application` (puertos y casos de uso con `@Transactional`) y `adapter` (REST y PostgreSQL). Un módulo usa otro solo a través de su `application` (por ejemplo, `sales` devuelve stock con `inventory.application.StockLedger`). `ArchitectureTest` hace fallar el build si se rompen estas reglas.

Requiere Java 21, Maven, Docker, Node.js y pnpm. Ejecutar `pnpm install` dentro de `back` para instalar las dependencias de las herramientas locales. El archivo `.env` local contiene contraseñas; no compartirlo ni subirlo a un repositorio.

En PowerShell, desde `back`, con un `.env` que tenga al menos `NORPRESS_DB_PASSWORD`, `NORPRESS_S3_ACCESS_KEY` y
`NORPRESS_S3_SECRET_KEY`, ejecutar `./start-local.ps1`. Lo propio de cada instalación también va en `.env` (por defecto
todo se llama `norpress`): `NORPRESS_COMPOSE_PROJECT`, `NORPRESS_DB_NAME`, `NORPRESS_DB_USER`, `NORPRESS_DB_VOLUME`,
`NORPRESS_MEDIA_VOLUME`, `NORPRESS_S3_BUCKET`, `NORPRESS_PUBLIC_URL` y, para entrar con Google o Facebook,
`NORPRESS_LOGTO_ISSUER` y `NORPRESS_LOGTO_CLIENT_ID`. Toda línea `NORPRESS_*` del `.env` llega al backend como
configuración (`NORPRESS_TRACKING_KEY` es `norpress.tracking.key`).

El backend escucha en `127.0.0.1:9001` y aplica sus migraciones al iniciar. Para preparar la importación, en otra terminal:

```powershell
$env:DB_PASSWORD=(Get-Content .env).Split('=',2)[1]
$env:DATABASE_URL="postgresql://<usuario>:$($env:DB_PASSWORD)@127.0.0.1:5433/<base>"   # NORPRESS_DB_USER y NORPRESS_DB_NAME
$env:CATALOG_DIR=(Resolve-Path ..\platform\.local-data).Path
node scripts/import-catalog.cjs             # simulación con rollback
node scripts/import-catalog.cjs --apply     # solo tras revisar el informe
```

El importador no actualiza productos ya existentes y registra conflictos para evitar sobrescribir cambios del administrador. No importa clientes ni pedidos.

### Historial completo de WooCommerce

`scripts/import-woocommerce.cjs` carga precios (normal, oferta y tasa de IVA), atributos, galería, clientes, direcciones, cupones, pedidos con sus líneas, envíos, descuentos y pagos, cotizaciones YITH, notas y los movimientos de inventario por venta. Lee de una copia **local** restaurada del dump de WordPress (nunca de producción) y es idempotente: cada registro se identifica por `source_key` y no se sobrescribe. Antes de confirmar compara contra WooCommerce los pedidos, las cotizaciones, las líneas, las ventas por año y las unidades por producto, y no confirma si algo descuadra.

```powershell
docker run -d --name wp-analysis -e MARIADB_ROOT_PASSWORD=<local> -p 127.0.0.1:3307:3306 mariadb:11
# restaurar el volcado de WordPress de la tienda en ese contenedor (por ejemplo, la base `tienda`)
$env:WP_DATABASE_URL="mysql://root:<local>@127.0.0.1:3307/tienda"
node scripts/import-woocommerce.cjs          # simulación con informe de conciliación
node scripts/import-woocommerce.cjs --apply  # confirma solo si la conciliación cuadra
```

Los precios se guardan **sin IVA** y cada producto apunta a una tasa de `tax_rate` (configurable en el panel, sección Impuestos). `price_cop` queda obsoleto y refleja `regular_price` hasta que una migración posterior lo elimine. Los pedidos en procesando, completado y en espera cuentan como venta pagada en los reportes. La base local contiene datos personales reales de clientes: no compartir volcados ni subirlos a un repositorio. Para crear el primer administrador, definir `ADMIN_EMAIL`, `ADMIN_PASSWORD` y opcionalmente `ADMIN_NAME` como variables de entorno y ejecutar `node scripts/create-admin.cjs`. Usar una contraseña única de al menos 12 caracteres; eliminar las variables después de usar el comando. Los demás usuarios (roles Administrador y Vendedor) se crean desde el panel, sección Usuarios: reciben una contraseña temporal que deben cambiar al entrar. Cinco intentos fallidos bloquean la cuenta 15 minutos; cada escritura de la API declara su permiso con `@Requires` y `ArchitectureTest` lo exige.

Para crear el primer usuario local de forma interactiva, ejecutar `./create-admin.ps1` mientras PostgreSQL y Quarkus están activos. Para reiniciar el backend con el almacenamiento local ya configurado, ejecutar `./start-local.ps1`. El panel está en `/admin` en el servidor Next.js; iniciar también el frontend desde `../front` con `pnpm dev`.

El entorno local usa MinIO en el puerto 19010 y el bucket privado de `NORPRESS_S3_BUCKET` (por defecto `norpress-media`), que `start-local.ps1` crea si falta. Para otro entorno, configurar `NORPRESS_S3_BUCKET`, `NORPRESS_S3_REGION`, `NORPRESS_S3_ENDPOINT` (solo para un servicio compatible) y las credenciales estándar del AWS SDK. No se han copiado los medios históricos: los enlaces importados siguen apuntando a la fuente original.

## Tienda pública: pagos, correo y prueba de punta a punta

Todo se configura en el panel, sección **Tienda**:

- **Perfil.** Quién es la tienda: nombre y nombre corto, razón social, NIT, dirección, ciudad y departamento,
  WhatsApp, teléfono, correo, horario, enlaces legales y color de marca. Los correos, el checkout, la pasarela, las
  respuestas a opiniones y todas las páginas compartidas del front lo leen de ahí (`GET /api/public/store`): nada de
  una tienda está escrito en el código. Quien compra en esa ciudad o departamento paga la **tarifa local** de Envíos.
  Una base nueva arranca con un perfil vacío; una base con pedidos importados de WooCommerce lo recibió lleno en `V20`.
  En el front, lo único propio de cada tienda es su home y sus archivos de logo (`shared/domain/brand-assets.ts`).
- **Pagos.** La tienda cobra con **un solo medio activo** (Wompi, PayU o transferencia) en **modo pruebas** o
  **producción**. Cada pasarela guarda credenciales separadas para cada modo; no se puede activar un medio, ni pasar a
  producción, si le faltan datos. Los pedidos hechos en modo pruebas quedan marcados como «Prueba» y no cuentan en los
  reportes de ventas.
  - PayU publica credenciales de pruebas para Colombia: comercio `508029`, cuenta `512321`.
  - En Wompi, la URL de eventos es la dirección de la tienda seguida de `/api/pagos/wompi`; PayU recibe su dirección
    de confirmación (`/api/pagos/payu`) en cada cobro.
- **Correo.** Cualquier servidor SMTP (Brevo, Google Workspace, Amazon SES). Sin servidor, cada correo (confirmación
  de pedido, pago recibido, despacho, confirmar correo, recuperar contraseña) queda en la **bandeja** del panel y no se
  envía; desde ahí se pueden abrir sus enlaces en local.

Las credenciales y la contraseña del correo se guardan cifradas con `NORPRESS_SECRETS_KEY` (32 bytes en base64, en
`.env`; `start-local.ps1` la crea si falta). Si esa llave cambia o se pierde, hay que volver a escribirlas en el panel.
`norpress.public-url` (por defecto `http://localhost:3100`) es la dirección pública que se usa en los enlaces de los
correos y en las direcciones de retorno de las pasarelas; en producción debe ser el dominio real con https.

### Seguimiento automático de envíos (17TRACK)

Al despachar con transportadora y guía, la tienda puede seguir la guía sola: la registra en 17TRACK, la consulta
cada 4 horas (tarea cada 30 minutos) y, cuando la transportadora confirma la entrega, marca el envío entregado y
completa el pedido. El cliente ve el paso a paso y el enlace a la página de la transportadora en su pedido; el
correo de despacho lleva ese enlace. El administrador lo activa en **Tienda, Envíos**.

- `NORPRESS_TRACKING_KEY`: la *Security Key* de 17TRACK (en `.env`; `start-local.ps1` la pasa). Sin ella el
  interruptor queda deshabilitado y el cliente solo ve la guía y el enlace.
- La tienda no tiene límite mensual propio: cuántas guías se siguen lo decide la cuenta de 17TRACK de cada tienda.
  Cada guía gasta una unidad de esa cuenta al empezar a seguirse; consultarla después no gasta. Si la cuenta se queda
  sin unidades, las guías esperan y se registran solas cuando la tienda recarga. El panel muestra el saldo de la cuenta
  y cuántas guías se empezaron en el mes (hora de Bogotá).

Prueba con un 17TRACK simulado (arranca el backend con `NORPRESS_TRACKING_KEY=smoke` y
`NORPRESS_TRACKING_URL=http://127.0.0.1:9099`):

```
DATABASE_URL=postgres://<usuario>:<clave>@127.0.0.1:5433/<base> node scripts/tracking-smoke-test.cjs
```

Prueba de punta a punta de la tienda (con el backend corriendo; deja la base como estaba):

```
DATABASE_URL=postgres://<usuario>:<clave>@127.0.0.1:5433/<base> node scripts/store-smoke-test.cjs
```

## Archivos en la nube (Cloudflare R2) y respaldos de la base

Los archivos de la tienda (fotos, catálogos, facturas, documentos legales) se guardan en un almacenamiento S3. Mientras
la tienda no configure el suyo, se usa el del servidor (`NORPRESS_S3_*`, MinIO). En **Ajustes → Archivos y respaldos**
la tienda pone su Cloudflare R2 (ID de la cuenta, bucket, Access Key ID y Secret Access Key; el secreto se guarda
cifrado con `NORPRESS_SECRETS_KEY`). Solo se guarda si se pudo escribir, leer y borrar un archivo de prueba. Con
"Copiar mis archivos a la nube" el servidor copia todos los archivos, comprueba que estén todos y la tienda pasa a usar
R2; el almacenamiento del servidor queda intacto como copia.

En Cloudflare, una vez:
1. Crear el bucket en R2 y un token de API de R2 con lectura y escritura **solo** sobre ese bucket.
2. Proteger `respaldos/mensuales/` contra borrado (R2 → bucket → Settings → Bucket lock rules, prefijo
   `respaldos/mensuales/`, unos 95 días).
3. Guardar `NORPRESS_SECRETS_KEY` del servidor en un gestor de contraseñas: sin ella no se abren los respaldos ni las
   credenciales guardadas.

**Respaldos:** con la tienda ya en R2, el panel define diario o semanal, la hora (Bogotá), cuántos guardar y cuántos
mensuales. Cada diez minutos el back mira si toca (`BackupJob`, hilo virtual; un candado de Postgres evita que dos
servidores respalden a la vez). El respaldo es `pg_dump --format=custom`, cifrado con AES-256-GCM y la llave del
servidor, en `respaldos/frecuentes/AAAA-MM-DD-HHmmss.dump.enc`; el primero de cada mes también en
`respaldos/mensuales/AAAA-MM.dump.enc`. Después borra los más viejos que pasen del máximo. Si falla, lo reintenta a la
hora (hasta tres veces) y avisa al buzón de la tienda. La imagen del back trae `pg_dump` 17; en local,
`NORPRESS_BACKUPS_PG_DUMP` puede apuntar a otro programa que escriba el dump en su salida.

**Restaurar** (a mano, nunca desde el panel):

    NORPRESS_SECRETS_KEY=... node scripts/descifrar-respaldo.cjs 2026-12-01-030000.dump.enc respaldo.dump
    createdb -U <usuario> norpress_restaurada
    pg_restore --no-owner --no-privileges -U <usuario> -d norpress_restaurada respaldo.dump

Restaura primero en una base aparte, revisa, y solo entonces cambia `DB_URL` del back a ella.
