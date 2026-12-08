#!/usr/bin/env python3
"""Regression tests for the rendered social-image check (standard library only)."""

import importlib.util
from html.parser import HTMLParser
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location(
    "check_social_images", Path(__file__).with_name("check-social-images.py"))
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)


class SocialImageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.page = self.root / "blog/example/index.html"
        self.page.parent.mkdir(parents=True)

    def post(self, image):
        self.page.write_text(
            '<meta property="og:type" content="article">'
            '<meta property="og:url" content="https://corrode.dev/blog/example/">'
            f'<meta property="og:image" content="{image}">', encoding="utf-8")

    def test_colocated_image(self):
        self.post("https://corrode.dev/blog/example/social.png")
        self.page.with_name("social.png").write_bytes(b"image")
        self.assertEqual(checker.check(self.root), (1, []))

    def test_fallback_image(self):
        self.post("/social/default.png")
        image = self.root / "social/default.png"
        image.parent.mkdir()
        image.write_bytes(b"image")
        self.assertEqual(checker.check(self.root), (1, []))

    def test_missing_and_empty_image(self):
        self.post("social.png")
        self.assertIn("missing or empty", checker.check(self.root)[1][0])
        self.page.with_name("social.png").touch()
        self.assertIn("missing or empty", checker.check(self.root)[1][0])

    def test_missing_metadata(self):
        self.post("")
        self.assertIn("missing og:image", checker.check(self.root)[1][0])

    def test_external_image(self):
        self.post("https://example.org/social.png")
        self.assertIn("must be local", checker.check(self.root)[1][0])

    def test_path_escape(self):
        self.post("/../outside.png")
        self.assertIn("escapes build", checker.check(self.root)[1][0])

    def test_redirects_and_sections_are_not_posts(self):
        self.page.write_text('<meta http-equiv="refresh" content="0;url=/blog/new/">')
        count, errors = checker.check(self.root)
        self.assertEqual(count, 0)
        self.assertIn("no rendered articles", errors[0])


class SocialMetadata(HTMLParser):
    def __init__(self):
        super().__init__()
        self.images = {}

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        key = attrs.get("property") or attrs.get("name")
        if tag == "meta" and key in {"og:image", "og:image:secure_url", "twitter:image"}:
            self.images.setdefault(key, []).append(attrs.get("content", ""))


@unittest.skipUnless(shutil.which("zola"), "zola is required for built metadata tests")
class BuiltSocialImageTests(unittest.TestCase):
    def test_iterator_social_metadata(self):
        project = Path(__file__).resolve().parent.parent
        with tempfile.TemporaryDirectory(prefix="corrode-social-test-") as temp:
            output = Path(temp) / "public"
            subprocess.run(
                ["zola", "build", "--output-dir", str(output),
                 "--base-url", "https://corrode.dev"],
                cwd=project, check=True, capture_output=True, text=True, timeout=120)
            for path, image in [
                ("iterator-cheat-sheet/index.html", "iterator-cheat-sheet/social.png"),
                ("index.html", "social/default.png"),
                ("blog/iterators/index.html", "blog/iterators/social.png"),
            ]:
                with self.subTest(page=path):
                    metadata = SocialMetadata()
                    metadata.feed((output / path).read_text(encoding="utf-8"))
                    self.assertEqual(metadata.images, {
                        key: [f"https://corrode.dev/{image}"]
                        for key in ("og:image", "og:image:secure_url", "twitter:image")
                    })
                    self.assertGreater((output / image).stat().st_size, 0)
            self.assertEqual(
                (output / "iterator-cheat-sheet/social.png").read_bytes(),
                (project / "content/iterator-cheat-sheet/social.png").read_bytes())


if __name__ == "__main__":
    unittest.main()
