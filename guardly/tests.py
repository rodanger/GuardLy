import io
import urllib.error
from email.message import Message
from unittest import mock

from django.test import RequestFactory, SimpleTestCase, override_settings

from guardly.dev_frontend import vite_proxy


def fake_response(body=b"<html></html>", status=200, ctype="text/html"):
    headers = Message()
    headers["Content-Type"] = ctype
    headers["ETag"] = '"abc"'
    resp = mock.MagicMock()
    resp.read.return_value = body
    resp.status = status
    resp.headers = headers
    resp.__enter__.return_value = resp
    return resp


@override_settings(GUARDLY_FRONTEND_DEV_URL="http://vite:5173/")
class ViteProxyTests(SimpleTestCase):
    def setUp(self):
        self.rf = RequestFactory()

    @mock.patch("guardly.dev_frontend.urllib.request.urlopen")
    def test_forwards_path_query_and_content_type(self, urlopen):
        urlopen.return_value = fake_response(b"export {}", ctype="text/javascript")
        r = vite_proxy(self.rf.get("/src/main.tsx?t=1"))
        sent = urlopen.call_args.args[0]
        self.assertEqual(sent.full_url, "http://vite:5173/src/main.tsx?t=1")
        self.assertEqual(sent.get_header("Host"), "localhost")
        self.assertEqual((r.status_code, r["Content-Type"], r["ETag"], r.content), (200, "text/javascript", '"abc"', b"export {}"))

    @mock.patch("guardly.dev_frontend.urllib.request.urlopen")
    def test_vite_errors_are_passed_through(self, urlopen):
        urlopen.side_effect = urllib.error.HTTPError("u", 404, "nf", Message(), io.BytesIO(b"no"))
        self.assertEqual(vite_proxy(self.rf.get("/x.js")).status_code, 404)

    @mock.patch("guardly.dev_frontend.urllib.request.urlopen", side_effect=urllib.error.URLError("refused"))
    def test_vite_down_gives_helpful_502(self, _):
        r = vite_proxy(self.rf.get("/"))
        self.assertEqual(r.status_code, 502)
        self.assertIn(b"npm run dev", r.content)

    def test_only_safe_methods(self):
        self.assertEqual(vite_proxy(self.rf.post("/")).status_code, 405)


def _reload_urls():
    import importlib

    from django.urls import clear_url_caches

    import guardly.urls

    importlib.reload(guardly.urls)
    clear_url_caches()


@override_settings(DEBUG=True, GUARDLY_FRONTEND_DEV_URL="http://vite:5173")
class ProxyRoutingTests(SimpleTestCase):
    """Con DEBUG el panel pasa por el proxy, sin tragarse la API ni el admin (con o sin barra)."""

    def setUp(self):
        _reload_urls()  # las URLs se construyen al importar: hay que recargarlas con DEBUG=True
        # Al terminar (ya fuera de override_settings) se vuelven a construir con la config real.
        self.addCleanup(_reload_urls)

    def test_api_admin_static_are_not_proxied(self):
        from django.urls import Resolver404, resolve

        for path in ("/api/devices/", "/api", "/admin/", "/admin", "/static/x.css"):
            try:
                match = resolve(path)
            except Resolver404:  # /api y /admin sin barra: 404 -> APPEND_SLASH redirige
                continue
            self.assertIsNot(match.func, vite_proxy, path)

    @mock.patch("guardly.dev_frontend.urllib.request.urlopen")
    def test_panel_routes_reach_proxy_through_urlconf(self, urlopen):
        urlopen.return_value = fake_response()
        for path in ("/", "/dispositivos", "/src/main.tsx"):
            self.assertEqual(self.client.get(path).status_code, 200, path)
        self.assertEqual(self.client.get("/admin").status_code, 301)  # APPEND_SLASH, no el panel


@override_settings(DEBUG=False, GUARDLY_FRONTEND_DEV_URL="http://vite:5173")
class ProxyDisabledInProductionTests(SimpleTestCase):
    def setUp(self):
        _reload_urls()
        self.addCleanup(_reload_urls)

    def test_not_registered_without_debug(self):
        from django.urls import Resolver404, resolve

        with self.assertRaises(Resolver404):
            resolve("/dispositivos")
