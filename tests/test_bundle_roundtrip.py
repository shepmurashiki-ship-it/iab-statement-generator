#!/usr/bin/env python3
"""Byte-exactness proof for the bundle tooling.

Rebuilding index.html from unmodified sources, with no Supabase resources
injected, must reproduce the committed artefact byte for byte. If this fails,
no other verification in this repo can be trusted: it would mean the build step
silently rewrites the approved statement output.
"""
import os
import subprocess
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools"))
import bundle  # noqa: E402

ROOT = bundle.ROOT
FAIL = []


def check(name, ok, detail=""):
    print(("PASS  " if ok else "FAIL  ") + name + (("  — " + detail) if detail and not ok else ""))
    if not ok:
        FAIL.append(name)


def git_show_original():
    """The artefact as first deployed, before any change in this repo."""
    return subprocess.run(
        ["git", "show", "314cacb:index.html"], cwd=ROOT, capture_output=True, text=True
    ).stdout


def main():
    original = git_show_original()
    check("original artefact readable from git", len(original) > 1_000_000, "%d bytes" % len(original))

    manifest, template, _, _ = bundle.split_index(original)
    app = bundle.get_app_script(template)

    # 1. template encoder reproduces the publisher's escaping exactly
    import re, json
    m = bundle.TEMPLATE_RE.search(original)
    check("template encoder is byte-exact", bundle.encode_template(template) == m.group(2))

    # 2. manifest encoder reproduces the publisher's JSON exactly
    m2 = bundle.MANIFEST_RE.search(original)
    check("manifest encoder is byte-exact", bundle.encode_manifest(manifest) == m2.group(2))

    # 3. full rebuild with no injected resources == original
    rebuilt = bundle.build_html(original, app, None, None)
    check("rebuild from unmodified source is byte-identical", rebuilt == original,
          "lengths %d vs %d" % (len(rebuilt), len(original)))

    # 4. every resource decodes
    bad = [u for u, e in manifest.items() if not bundle.resource_bytes(e)]
    check("all %d bundle resources decode" % len(manifest), not bad, str(bad))

    print()
    if FAIL:
        print("FAILED: " + ", ".join(FAIL))
        return 1
    print("bundle round-trip: all checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
