"""`runserver` que además arranca el panel (Vite en frontend/).

    python3 manage.py runserver                # Django + panel, todo en :8000 (Vite corre detrás en :5173)
    python3 manage.py runserver --no-frontend  # solo Django
"""
import atexit
import os
import shutil
import subprocess

from django.conf import settings
from django.contrib.staticfiles.management.commands.runserver import Command as RunserverCommand

FRONTEND_DIR = settings.BASE_DIR / "frontend"
FRONTEND_URL = "http://localhost:5173"


class Command(RunserverCommand):
    help = "Inicia Django y el servidor de desarrollo del panel (Vite)."

    def add_arguments(self, parser):
        super().add_arguments(parser)
        parser.add_argument("--no-frontend", action="store_true", help="No arrancar el panel (Vite).")

    def handle(self, *args, **options):
        # Con autoreload, Django reinicia un proceso hijo (RUN_MAIN=true) en cada cambio.
        # Vite se lanza solo desde el proceso principal para no reiniciarlo cada vez.
        if not options["no_frontend"] and os.environ.get("RUN_MAIN") != "true":
            self.start_frontend()
        super().handle(*args, **options)

    def start_frontend(self):
        npm = shutil.which("npm")
        if not npm:
            self.stderr.write(self.style.WARNING("npm no encontrado: el panel no se iniciará."))
            return
        if not (FRONTEND_DIR / "node_modules").exists():
            self.stderr.write(self.style.WARNING(f"Falta node_modules: ejecuta `npm install` en {FRONTEND_DIR}."))
            return
        # Puerto: VITE_PORT (por defecto 5173), el mismo que usa el websocket de recarga (vite.config.ts).
        proc = subprocess.Popen([npm, "run", "dev"], cwd=FRONTEND_DIR)

        def stop():
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()

        atexit.register(stop)
        self.stdout.write(self.style.SUCCESS(f"Panel (Vite) iniciado en {FRONTEND_URL}; ábrelo desde el puerto de Django"))
