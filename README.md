# GuardLy

Control parental propio: backend Django + DRF, panel React (`frontend/`) y agente Android
como Device Owner (`android/`, ver `android/PROVISIONING.md`).

## Docker

Requisitos: Docker con Compose v2.

```bash
cp .env.example .env
# Edita .env: como mínimo DJANGO_SECRET_KEY, DB_PASSWORD y DJANGO_ALLOWED_HOSTS
```

Genera una clave con:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(50))"
```

### Producción

```bash
docker compose up -d --build
docker compose exec web python manage.py createsuperuser
```

Levanta tres servicios:

| Servicio | Qué hace |
|---|---|
| `db` | PostgreSQL 17. Los datos persisten en el volumen `pgdata`. |
| `web` | Django con gunicorn (3 workers). Al arrancar aplica las migraciones y crea la tabla de caché. |
| `nginx` | Sirve el panel en `/`, los estáticos en `/static/` y hace de proxy de `/api/` y `/admin/` hacia `web`. Puerto `HTTP_PORT` (por defecto 80). |

Compose fija estas variables por encima de `.env`: `DB_HOST=db`, `DJANGO_NUM_PROXIES=1` y
`DJANGO_CACHE_BACKEND=db`. La caché compartida hace falta para que los throttles cuenten igual
en todos los workers.

### HTTPS

Con `DJANGO_DEBUG=False`, Django activa por defecto la redirección a HTTPS, HSTS y las cookies
`Secure`. nginx no trae certificados, así que hay dos opciones:

- **Con TLS (recomendado):** pon un proxy con certificados delante (Caddy, Traefik, Cloudflare
  Tunnel…). En `docker/nginx.conf` cambia `X-Forwarded-For` a `$proxy_add_x_forwarded_for`
  y `X-Forwarded-Proto` al valor que envíe ese proxy, y sube `DJANGO_NUM_PROXIES` a `2`.
  Define también `CSRF_TRUSTED_ORIGINS=https://tu-dominio`.
- **Solo en tu red local, sin TLS:** pon `DJANGO_HTTPS=False` en `.env`. El token del
  dispositivo viajará en claro por la red.

Comprueba la configuración con:

```bash
docker compose exec web python manage.py check --deploy
```

### Desarrollo

```bash
DEV_UID=$(id -u) DEV_GID=$(id -g) docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

- Panel y API se sirven juntos en **http://localhost:8000**, con recarga automática del backend
  (`runserver`) y del panel (Vite, servicio `frontend`).
- Usa `DEBUG=True` y no levanta nginx.
- El código va montado como volumen. El primer arranque tarda un poco más porque instala las
  dependencias del panel; después solo se reinstalan si cambia `package-lock.json`.
- Postgres queda expuesto en `127.0.0.1:5433`.
- Para correr los tests dentro: `docker compose -f docker-compose.yml -f docker-compose.dev.yml exec web python manage.py test`.

El archivo de desarrollo se llama `docker-compose.dev.yml` y no `docker-compose.override.yml`
a propósito. Compose carga el `override` automáticamente, y un `docker compose up` en el
servidor arrancaría `runserver` con DEBUG.

## Sin Docker

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # DJANGO_DEBUG=True para desarrollo
python manage.py migrate
python manage.py runserver      # panel + API en http://localhost:8000
python manage.py test
```

### Cómo se sirven juntos en desarrollo

`runserver` arranca Vite en segundo plano (:5173). Con `DEBUG=True`, Django reenvía a Vite todo
lo que no sea `/api/`, `/admin/` o `/static/` (`guardly/dev_frontend.py`). El websocket de la
recarga en caliente va directo a :5173, porque `runserver` no puede reenviar websockets; por eso
ese puerto tiene que estar accesible desde tu navegador.

Si Vite ya corre en otro sitio, indícalo con `GUARDLY_FRONTEND_DEV_URL`. En producción
(`DEBUG=False`) este reenvío no existe: el panel compilado lo sirve nginx.

## Login con Google

El panel muestra «Continuar con Google» cuando `GOOGLE_OAUTH_CLIENT_ID` está definido.

1. En [Google Cloud Console](https://console.cloud.google.com/apis/credentials) crea un **ID de
   cliente de OAuth** de tipo **Aplicación web**.
2. En **Orígenes de JavaScript autorizados** añade `http://localhost:8000` (desarrollo) y tu
   dominio de producción (`https://…`). No hacen falta URIs de redirección: el login usa una
   ventana emergente.
3. Copia el ID de cliente (`…apps.googleusercontent.com`) en `.env` como
   `GOOGLE_OAUTH_CLIENT_ID` y reinicia el backend.

**Quién puede entrar:** cualquier cuenta de Google con email verificado (registro abierto).

- Si el email ya tiene usuario en GuardLy, entra en esa cuenta.
- Si no, se crea un padre nuevo: username sacado del email, sin contraseña (solo entra con
  Google) y nunca staff ni superusuario.
- Cada padre solo ve sus propios hijos/as, dispositivos, reglas y actividad: todas las vistas
  filtran por `parent=request.user`.
- Se rechaza el email no verificado, el que coincide con varios usuarios y el de un usuario
  desactivado (no se le crea otra cuenta).
- En Google Cloud la app debe estar publicada (**In production**); en modo *Testing* Google solo
  deja entrar a los test users.

Todos los intentos quedan en el log `guardly.security`.

## Login con GitHub

El panel muestra «Continue with GitHub» cuando `GITHUB_OAUTH_CLIENT_ID` y
`GITHUB_OAUTH_CLIENT_SECRET` están definidos.

1. En [GitHub → Settings → Developer settings → OAuth Apps](https://github.com/settings/developers)
   crea una **OAuth App**.
2. **Authorization callback URL:** `https://<tu-dominio>/login/github`. Una OAuth App admite un
   solo callback: para desarrollo crea otra con `http://localhost:8000/login/github`.
3. Copia el Client ID y genera un Client Secret; ponlos en `.env` y reinicia el backend.

A diferencia de Google, GitHub **no crea cuentas**: solo entra un padre que **ya existe** y cuyo email coincide con uno
de los emails **verificados** de la cuenta de GitHub (se pide el scope `user:email` solo para
leerlos). Si esos emails apuntan a varios usuarios, se rechaza. El `state` anti-CSRF lo genera y
comprueba el panel, y el client secret nunca sale del servidor.

## Seguridad

- **Autenticación del agente:** `Authorization: Device <token>`. En la base de datos solo se
  guarda el SHA-256 del token y del código de vinculación. En la tablet, el token se guarda
  cifrado con una clave AES del Android Keystore.
- **Límites de peticiones:**
  - Vinculación: 10/hora por IP.
  - Endpoints del agente: 120/min por dispositivo.
  - Ingesta DNS: 60/min por IP.
  - Los lotes de uso y eventos admiten como mucho 500 elementos, y los de DNS 1000.
  - Los límites se ajustan con `THROTTLE_*`.
- **`DJANGO_NUM_PROXIES`** debe coincidir con el número de proxies que tienes delante. Si es
  mayor, un cliente puede falsear su IP con `X-Forwarded-For` y saltarse los límites.
- **Logs de seguridad:** el logger `guardly.security` escribe una línea JSON por evento. Los
  eventos son:
  - `device_auth_invalid_token` y `device_auth_malformed`
  - `enroll_invalid_code` y `device_enrolled`
  - `dns_ingest_invalid_key`
  - `throttled`
  - `tamper_attempt`
  - `oauth_login`, `oauth_denied`, `oauth_invalid_token` y `oauth_unverified_email`

  Ejemplo para filtrarlos:

  ```bash
  docker compose logs web | grep '"logger": "guardly.security"'
  ```

## Notificaciones push (FCM)

`GUARDLY_PUSH_BACKEND=log` solo registra en el log. Las órdenes llegan igualmente, porque el
agente consulta el servidor cada 60 s. Para activar FCM falta:

1. Crear un proyecto en Firebase y registrar la app Android `studio.rodv.guardly`.
2. Añadir `google-services.json` a `android/app/`, más el plugin `com.google.gms.google-services`,
   la dependencia `firebase-messaging` y un `FirebaseMessagingService` que despierte al agente
   y envíe el `fcm_token` en el heartbeat. El backend ya recibe ese campo.
3. Generar una cuenta de servicio de Firebase y montar su JSON en el contenedor como secreto,
   nunca dentro de la imagen.
4. Añadir `firebase-admin` al backend e implementar el backend `fcm` en `notifications/push.py`.
5. Para avisar al padre también hace falta un `fcm_token` del padre. Hoy el panel es web, así
   que habría que añadir Web Push o una app.
