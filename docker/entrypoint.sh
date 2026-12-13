#!/bin/sh
set -e
# Migraciones y tabla de caché (throttles compartidos entre workers) antes de arrancar.
# DJANGO_MIGRATE=0 para desactivarlo (p. ej. si algún día hay varias réplicas).
if [ "${DJANGO_MIGRATE:-1}" = "1" ]; then
    python manage.py migrate --noinput
    python manage.py createcachetable
fi
exec "$@"
