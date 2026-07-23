#!/usr/bin/env python3
"""Bundle tooling for the iAB Statement Generator.

The deployed artefact `index.html` is a single-file bundle: a loader script, a
`__bundler/manifest` (uuid -> gzip+base64 resource) and a `__bundler/template`
(the real document, JSON-encoded). The loader decodes each resource to a blob
URL and substitutes the uuid inside the template.

There is no upstream build for that bundle, so this module provides the two
halves we need to work on it safely:

  extract  index.html            -> src/ (app source, page template, vendor libs)
  build    src/ + index.html     -> index.html (re-injected, byte-stable)

`build` is byte-exact: rebuilding from unmodified sources reproduces the input
file byte for byte (verified by tests/test_bundle_roundtrip.py). That property
is what makes editing a compiled artefact safe — any unintended change to the
approved statement output shows up as a diff.
"""

import base64
import gzip
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, "index.html")
SRC = os.path.join(ROOT, "src")

# Fixed uuids for the resources this project adds to the bundle. They must be
# stable across builds (the template references them literally) and must not
# collide with the publisher's uuids.
UUID_SUPABASE_VENDOR = "1a5b0c7e-9d31-4f28-8c60-51e0b7a24d10"
UUID_SUPABASE_LAYER = "2b6c1d8f-0e42-4a39-9d71-62f1c8b35e21"

APP_SCRIPT_RE = re.compile(
    r'(<script type="text/x-dc" data-dc-script="">)(.*?)(</script>)', re.S
)
MANIFEST_RE = re.compile(
    r'(<script type="__bundler/manifest">\s*)(\{.*?\})(\s*</script>)', re.S
)
TEMPLATE_RE = re.compile(
    r'(<script type="__bundler/template">\s*)(".*?")(\s*</script>)', re.S
)


def encode_template(text):
    """Encode a template string exactly the way the publisher's bundler does.

    Differences from a plain json.dumps: non-ASCII is left literal, and only the
    `/` of a closing tag is escaped (so `</script>` inside the template cannot
    terminate the host script element)."""
    return json.dumps(text, ensure_ascii=False).replace("</", "<\\u002F")


def encode_manifest(obj):
    return json.dumps(obj, separators=(",", ":"))


def read_index(path=INDEX):
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def split_index(src):
    m_man = MANIFEST_RE.search(src)
    m_tpl = TEMPLATE_RE.search(src)
    if not m_man or not m_tpl:
        raise SystemExit("index.html is not a recognised bundle (manifest/template missing)")
    manifest = json.loads(m_man.group(2))
    template = json.loads(m_tpl.group(2))
    return manifest, template, m_man, m_tpl


def get_app_script(template):
    m = APP_SCRIPT_RE.search(template)
    if not m:
        raise SystemExit("application script block not found in template")
    return m.group(2)


def resource_bytes(entry):
    raw = base64.b64decode(entry["data"])
    if entry.get("compressed"):
        raw = gzip.decompress(raw)
    return raw


def make_resource(data_bytes, mime, compress=True):
    """Build a manifest entry. mtime=0 keeps gzip output deterministic."""
    if compress:
        payload = gzip.compress(data_bytes, compresslevel=9, mtime=0)
    else:
        payload = data_bytes
    return {
        "mime": mime,
        "compressed": bool(compress),
        "data": base64.b64encode(payload).decode("ascii"),
    }


# --------------------------------------------------------------------------
# extract
# --------------------------------------------------------------------------
def cmd_extract():
    src = read_index()
    manifest, template, _, _ = split_index(src)
    os.makedirs(SRC, exist_ok=True)
    os.makedirs(os.path.join(SRC, "vendor"), exist_ok=True)

    app = get_app_script(template)
    with open(os.path.join(SRC, "app.jsx"), "w", encoding="utf-8") as fh:
        fh.write(app)

    shell = APP_SCRIPT_RE.sub(lambda m: m.group(1) + "@@APP_SCRIPT@@" + m.group(3), template)
    with open(os.path.join(SRC, "page.template.html"), "w", encoding="utf-8") as fh:
        fh.write(shell)

    ext = {}
    m_ext = re.search(
        r'<script type="__bundler/ext_resources">\s*(\[.*?\])\s*</script>', src, re.S
    )
    if m_ext:
        for e in json.loads(m_ext.group(1)):
            ext[e["uuid"]] = e["id"]

    listing = []
    for uuid, entry in manifest.items():
        data = resource_bytes(entry)
        listing.append(
            {
                "uuid": uuid,
                "mime": entry["mime"],
                "bytes": len(data),
                "compressed": bool(entry.get("compressed")),
                "external": ext.get(uuid, ""),
            }
        )
    listing.sort(key=lambda r: -r["bytes"])
    with open(os.path.join(SRC, "resources.json"), "w", encoding="utf-8") as fh:
        json.dump(listing, fh, indent=2)
    print("extracted %d resources, app.jsx %d bytes" % (len(listing), len(app)))


# --------------------------------------------------------------------------
# build
# --------------------------------------------------------------------------
def build_html(index_src, app_src, layer_js, vendor_js):
    manifest, template, m_man, m_tpl = split_index(index_src)

    # 1. application source. A plain replacement (not re.sub's template
    #    expansion) so backslashes in the source are never reinterpreted.
    m_app = APP_SCRIPT_RE.search(template)
    template = template[: m_app.start(2)] + app_src + template[m_app.end(2) :]

    # 2. Supabase resources. Registered in the manifest and referenced from the
    #    template so the artefact stays fully self-contained (no CDN at runtime).
    if vendor_js is not None:
        manifest[UUID_SUPABASE_VENDOR] = make_resource(vendor_js, "application/javascript")
    if layer_js is not None:
        manifest[UUID_SUPABASE_LAYER] = make_resource(layer_js, "application/javascript")

    tags = (
        '<script src="%s"></script>\n<script src="%s"></script>\n'
        % (UUID_SUPABASE_VENDOR, UUID_SUPABASE_LAYER)
    )
    if layer_js is not None and vendor_js is not None and UUID_SUPABASE_LAYER not in template:
        # Inject alongside the other vendored libraries, inside <helmet>. The dc
        # runtime hoists that block into <head>, so these load exactly the way
        # xlsx/jsPDF/html2canvas do — and before the app boots. Anywhere after
        # </x-dc> is NOT executed.
        marker = "</helmet>"
        idx = template.index(marker)
        template = template[:idx] + tags + template[idx:]

    out = index_src
    out = out[: m_tpl.start(2)] + encode_template(template) + out[m_tpl.end(2) :]
    m_man2 = MANIFEST_RE.search(out)
    out = out[: m_man2.start(2)] + encode_manifest(manifest) + out[m_man2.end(2) :]
    return out


def cmd_build(check_only=False):
    index_src = read_index()
    with open(os.path.join(SRC, "app.jsx"), encoding="utf-8") as fh:
        app_src = fh.read()

    layer_path = os.path.join(SRC, "iab-supabase.js")
    vendor_path = os.path.join(SRC, "vendor", "supabase-js.min.js")
    layer_js = open(layer_path, "rb").read() if os.path.exists(layer_path) else None
    vendor_js = open(vendor_path, "rb").read() if os.path.exists(vendor_path) else None

    out = build_html(index_src, app_src, layer_js, vendor_js)
    if check_only:
        same = out == index_src
        print("BUILD-CLEAN" if same else "BUILD-DIRTY (index.html differs from src/)")
        return 0 if same else 1
    with open(INDEX, "w", encoding="utf-8") as fh:
        fh.write(out)
    print("built index.html (%d bytes)" % len(out))
    return 0


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "build"
    if cmd == "extract":
        cmd_extract()
    elif cmd == "build":
        sys.exit(cmd_build())
    elif cmd == "check":
        sys.exit(cmd_build(check_only=True))
    else:
        raise SystemExit("usage: bundle.py [extract|build|check]")
