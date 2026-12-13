# GuardLy — instalar en la tablet como Device Owner

> Android solo permite asignar un *Device Owner* por adb si **no hay ninguna cuenta** en la tablet
> (Google, Samsung…). En la práctica: reseteo de fábrica → instalar GuardLy → después añadir cuentas.

## 1. Preparar la tablet
1. Haz copia de seguridad de lo que ella quiera conservar (fotos, partidas…).
2. **Ajustes → Restablecer → Restablecer datos de fábrica.**
3. En el asistente inicial: conecta el Wi-Fi de casa y **omite iniciar sesión con Google** (y Samsung, si aparece).
4. Activa las opciones de desarrollador: *Ajustes → Acerca de la tablet → toca 7 veces "Número de compilación"*.
5. *Opciones de desarrollador → Depuración USB* → activar.

## 2. Instalar y provisionar (desde el ordenador)
```bash
cd ~/Desktop/GuardLy/android
export JAVA_HOME=~/android-studio/jbr && ./gradlew assembleDebug   # si hay cambios

adb devices                                   # acepta el aviso en la tablet
adb install -t app/build/outputs/apk/debug/app-debug.apk
adb shell dpm set-device-owner studio.rodv.guardly/.core.AdminReceiver
adb shell appops set studio.rodv.guardly GET_USAGE_STATS allow
```
`set-device-owner` debe responder `Success: Device owner set to package ...`.
Si dice *"there are already some accounts on the device"*, quedan cuentas: vuelve al paso 1.

## 3. Vincular con el panel
1. En el ordenador: `python3 manage.py runserver 0.0.0.0:8000` (la tablet necesita llegar por la red local).
2. Panel → **Dispositivos** → añade a tu hija y la tablet → **Crear y obtener código** (caduca en 15 min).
3. En la tablet abre **GuardLy** → Servidor `http://<IP-del-ordenador>:8000` → código → **Vincular**.
4. Ya puedes añadir su cuenta de Google en la tablet.

Comprueba en el panel (Inicio) que la tablet aparece **En línea** con batería y almacenamiento.

## Rescate (quitar GuardLy)
La versión de desarrollo es *testOnly* y la depuración USB nunca se bloquea, así que:
```bash
adb shell dpm remove-active-admin studio.rodv.guardly/.core.AdminReceiver
adb uninstall studio.rodv.guardly
```

## Notas
- La IP del ordenador puede cambiar; si el router se la cambia, actualiza `DJANGO_ALLOWED_HOSTS` en `.env`
  y vuelve a vincular (o reserva esa IP en el router).
- Sin conexión, la tablet sigue aplicando la última política recibida (horarios y límites incluidos).
  Un bloqueo manual desde el panel solo se quita cuando la tablet vuelve a contactar con el servidor.
