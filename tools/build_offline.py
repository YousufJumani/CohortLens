#!/usr/bin/env python3
"""Package the existing Vite build into a self-contained offline ZIP."""

from __future__ import annotations

import argparse
import base64
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

SCRIPT = re.compile(r'<script type="module" crossorigin src="(\./assets/[^"]+\.js)"></script>')
STYLE = re.compile(r'<link rel="stylesheet" crossorigin href="(\./assets/[^"]+\.css)"\s*/?>')
ICON = 'href="./mark.svg"'
APP_ICON = './mark.svg'
START_HERE = """CohortLens - portable offline demo

1. Extract this ZIP archive.
2. Open CohortLens.html in a current desktop browser (Chrome, Edge or Firefox).
3. Explore the synthetic demo or import your own aggregate results CSV.
4. Use Export report to download a Markdown report or CSV comparison.

No install, account, server, internet connection or API key is required.
Browser policies for local files may restrict persistent local storage; export
your work before closing the tab. Never import identifying or confidential data.
The example data and intervals are illustrative, not clinical evidence.

Source and build instructions:
https://github.com/YousufJumani/CohortLens
"""


def read_asset(root: Path, pattern: re.Pattern[str], html: str) -> tuple[str, str]:
    tags = list(pattern.finditer(html))
    if len(tags) != 1:
        raise ValueError(f"Expected exactly one matching Vite asset in index.html: {pattern.pattern}")
    match = tags[0]
    path = (root / match.group(1)).resolve()
    if not path.is_relative_to(root.resolve()) or not path.is_file():
        raise ValueError(f"Missing or invalid build asset: {match.group(1)}")
    return match.group(0), path.read_text(encoding="utf-8")


def build_html(dist: Path) -> str:
    """Inline the production bundle, stylesheet and local SVG mark."""
    html = (dist / "index.html").read_text(encoding="utf-8")
    script_tag, script = read_asset(dist, SCRIPT, html)
    style_tag, style = read_asset(dist, STYLE, html)
    if html.count(ICON) != 1 or script.count(APP_ICON) != 1:
        raise ValueError("Unexpected favicon or logo reference; update the offline bundler.")
    if "</script" in script.lower() or "</style" in style.lower():
        raise ValueError("Unsafe inline asset terminator; update the offline bundler.")
    if re.search(r"\bimport\s*\(", script) or re.search(r"\burl\s*\(", style, re.IGNORECASE):
        raise ValueError("The build depends on additional assets; update the offline bundler.")
    icon = "data:image/svg+xml;base64," + base64.b64encode((dist / "mark.svg").read_bytes()).decode("ascii")
    html = html.replace(ICON, f'href="{icon}"')
    script = script.replace(APP_ICON, icon)
    html = html.replace(script_tag, '<script type="module">' + script + "</script>")
    html = html.replace(style_tag, "<style>" + style + "</style>")
    return html


def write_zip(output: Path, document: str) -> None:
    """Write stable member names, timestamps and compression for reproducibility."""
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, mode="w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for name, content in (("CohortLens.html", document), ("START_HERE.txt", START_HERE)):
            member = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            member.compress_type = ZIP_DEFLATED
            member.create_system = 3
            member.external_attr = 0o644 << 16
            archive.writestr(member, content.encode("utf-8"), compress_type=ZIP_DEFLATED, compresslevel=9)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=Path("dist"), help="Vite production output directory")
    parser.add_argument("--output", type=Path, default=Path("demo/CohortLens-offline.zip"))
    args = parser.parse_args()
    try:
        document = build_html(args.dist)
        write_zip(args.output, document)
        print(f"Wrote {args.output} ({args.output.stat().st_size:,} bytes).")
        return 0
    except (ValueError, OSError) as error:
        parser.exit(1, f"Error: {error}\n")


if __name__ == "__main__":
    raise SystemExit(main())
