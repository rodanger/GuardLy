# syntax=docker/dockerfile:1
# Un solo Dockerfile con dos imágenes finales:
#   --target web    Django + gunicorn
#   --target nginx  reverse proxy con el panel (React) y los estáticos de Django ya compilados

# ---------- deps: dependencias de Python en un venv ----------
FROM python:3.12-slim AS deps
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
COPY requirements.txt /tmp/requirements.txt
RUN python -m venv /venv && /venv/bin/pip install -r /tmp/requirements.txt

# ---------- web: imagen final del backend ----------
FROM python:3.12-slim AS web
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH="/venv/bin:$PATH"
RUN useradd --system --uid 10001 --home-dir /app app
WORKDIR /app
COPY --from=deps /venv /venv
COPY . .
# collectstatic no toca la base de datos; la clave solo existe durante este paso.
RUN DJANGO_SECRET_KEY=solo-para-build python manage.py collectstatic --noinput \
    && chmod +x docker/entrypoint.sh
USER app
EXPOSE 8000
ENTRYPOINT ["/app/docker/entrypoint.sh"]
CMD ["gunicorn", "guardly.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "3", "--access-logfile", "-", "--no-control-socket"]

# ---------- panel: build del frontend ----------
FROM node:22-alpine AS panel
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---------- nginx: proxy + estáticos ----------
FROM nginx:1.29-alpine AS nginx
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=panel /frontend/dist /usr/share/nginx/html
COPY --from=web /app/staticfiles /usr/share/nginx/static
