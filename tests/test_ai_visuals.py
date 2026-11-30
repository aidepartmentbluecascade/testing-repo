"""Real HTTP checks for the Visual Studio entry point and explicitly allowed assets."""
import json
from pathlib import Path
import re
import sys
import threading
import unittest
from urllib import error, request

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server import PortalServer, TutorService


class VisualStudioRoutes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        course = json.loads((ROOT / "course.json").read_text())
        cls.httpd = PortalServer(("127.0.0.1", 0), TutorService(course, "", ""), set())
        port = cls.httpd.server_address[1]
        cls.httpd.allowed_hosts = {f"127.0.0.1:{port}"}
        cls.origin = f"http://127.0.0.1:{port}"
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join(timeout=2)

    def test_visual_page_and_every_script_use_exact_local_source_and_csp(self):
        html = (ROOT / "ai-visuals.html").read_text()
        assets = re.findall(r'(?:src|href)="(/(?:ai-visuals|learning-level)[^"#]+)"', html)
        routes = [("/ai-visuals", "ai-visuals.html"), ("/ai-visuals.html", "ai-visuals.html")]
        routes += [(asset, asset[1:]) for asset in assets]
        for route, filename in routes:
            with self.subTest(route=route), request.urlopen(self.origin + route, timeout=5) as response:
                self.assertEqual(response.status, 200)
                self.assertEqual(response.read(), (ROOT / filename).read_bytes())
                expected = "text/javascript" if filename.endswith(".js") else "text/css" if filename.endswith(".css") else "text/html"
                self.assertEqual(response.headers.get_content_type(), expected)
                self.assertIn("script-src 'self'", response.headers["Content-Security-Policy"])
                self.assertNotIn("unsafe-inline", response.headers["Content-Security-Policy"])

    def test_both_portal_and_roadmap_expose_the_visual_studio(self):
        with request.urlopen(self.origin + "/", timeout=5) as response:
            text = response.read().decode()
            self.assertIn("aiVisualsNav", text)
            self.assertIn("aiVisualsCard", text)
        with request.urlopen(self.origin + "/ai-roadmap", timeout=5) as response:
            text = response.read().decode()
            self.assertIn('href="/ai-visuals"', text)
            self.assertIn('/ai-visuals-links.js', text)

    def test_visual_route_does_not_open_arbitrary_files(self):
        for route in ("/ai-visuals/../server.py", "/scripts/build_visual_catalog.cjs", "/ai-visuals/unknown.js"):
            with self.subTest(route=route), self.assertRaises(error.HTTPError) as caught:
                request.urlopen(self.origin + route, timeout=5)
            self.assertEqual(caught.exception.code, 404)


if __name__ == "__main__":
    unittest.main()
