import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile
from tools.build_offline import build_html, write_zip


class OfflinePackageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.dist = self.root / "dist"
        (self.dist / "assets").mkdir(parents=True)
        (self.dist / "index.html").write_text(
            '<html><head><link rel="icon" href="./mark.svg">'
            '<script type="module" crossorigin src="./assets/index-example.js"></script>'
            '<link rel="stylesheet" crossorigin href="./assets/index-example.css"></head>'
            '<body><div id="root"></div></body></html>',
            encoding="utf-8",
        )
        (self.dist / "mark.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"/>', encoding="utf-8")
        (self.dist / "assets/index-example.js").write_text('const icon="./mark.svg";', encoding="utf-8")
        (self.dist / "assets/index-example.css").write_text("body{color:green}", encoding="utf-8")

    def test_inlines_bundle_style_and_logo(self):
        result = build_html(self.dist)
        self.assertIn('<script type="module">const icon="data:image/svg+xml;base64,', result)
        self.assertIn("<style>body{color:green}</style>", result)
        self.assertNotIn("./assets/", result)
        self.assertNotIn("./mark.svg", result)
        self.assertEqual(result.count("data:image/svg+xml;base64,"), 2)

    def test_reproducible_archive(self):
        html = build_html(self.dist)
        first = self.root / "first.zip"
        second = self.root / "second.zip"
        write_zip(first, html)
        write_zip(second, html)
        self.assertEqual(first.read_bytes(), second.read_bytes())
        with ZipFile(first) as archive:
            self.assertEqual(archive.namelist(), ["CohortLens.html", "START_HERE.txt"])
            self.assertEqual(archive.read("CohortLens.html").decode("utf-8"), html)
            self.assertIsNone(archive.testzip())

    def test_missing_or_additional_asset_rejected(self):
        (self.dist / "assets/index-example.css").write_text("body{background:url('./extra.png')}", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "additional assets"):
            build_html(self.dist)
        (self.dist / "assets/index-example.css").unlink()
        with self.assertRaisesRegex(ValueError, "Missing or invalid"):
            build_html(self.dist)


if __name__ == "__main__":
    unittest.main()
