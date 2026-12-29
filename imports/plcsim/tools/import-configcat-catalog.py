"""Generate PLCSIM's device map from Sid's EtherCAT Configurator catalogue.

The configurator's project files reference parts by `catId` only, so PLCSIM
needs to know how many channels each part has and in which direction before it
can lay out a process image. This script reads the configurator's catalogue
sources and emits a compact JSON map.

    python tools/import-configcat-catalog.py [path-to-ConfigCAT] [out.json]

Defaults to a sibling ConfigCAT checkout and src/ecat/configcat-catalog.json.
Re-run it whenever the configurator's catalogue changes.
"""

import json
import os
import re
import sys

FIELD = {
    'name': re.compile(r'\bname:\s*"((?:[^"\\]|\\.)*)"'),
    'io': re.compile(r'\bio:\s*(?:"(di|do|ai|ao)"|null)'),
    'ch': re.compile(r'\bch:\s*(\d+)'),
    'fn': re.compile(r'\bfn:\s*"([^"]*)"'),
    'etg': re.compile(r'\betg:\s*"([^"]*)"'),
}
ID = re.compile(r'\{\s*id:\s*"([^"]+)"')


def parse_catalog(text):
    """Pull one record per `{ id: "..." ...}` object literal."""
    out = {}
    for m in ID.finditer(text):
        part_id = m.group(1)
        # the record ends at the next top-level '}' — good enough for these
        # single-line-per-part sources, and we only read scalar fields
        end = text.find('\n', m.end())
        chunk = text[m.start(): end if end > 0 else len(text)]
        rec = {}
        name = FIELD['name'].search(chunk)
        if name:
            rec['name'] = name.group(1)
        io = FIELD['io'].search(chunk)
        if io and io.group(1):
            rec['io'] = io.group(1)
        ch = FIELD['ch'].search(chunk)
        if ch:
            rec['ch'] = int(ch.group(1))
        fn = FIELD['fn'].search(chunk)
        if fn:
            rec['fn'] = fn.group(1)
        etg = FIELD['etg'].search(chunk)
        if etg:
            rec['etg'] = etg.group(1)
        # only keep what PLCSIM actually uses
        if part_id not in out or rec.get('io'):
            out[part_id] = rec
    return out


def main():
    src_root = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))), '..', 'ConfigCAT')
    out_path = sys.argv[2] if len(sys.argv) > 2 else os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src', 'ecat', 'configcat-catalog.json')

    catalog = {}
    found = []
    for fname in ('catalog.js', 'catalog-extended.js', 'catalog-etg.js'):
        path = os.path.join(src_root, 'src', fname)
        if not os.path.exists(path):
            continue
        with open(path, encoding='utf-8') as fh:
            parsed = parse_catalog(fh.read())
        found.append(f'{fname}: {len(parsed)}')
        for k, v in parsed.items():
            if k not in catalog or v.get('io'):
                catalog[k] = v

    if not catalog:
        sys.exit(f'no catalogue sources found under {src_root}/src')

    io_parts = {k: v for k, v in catalog.items() if v.get('io') and v.get('ch')}
    payload = {
        'generatedFrom': "Sid's EtherCAT Configurator",
        'parts': catalog,
    }
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, 'w', encoding='utf-8') as fh:
        json.dump(payload, fh, indent=0, sort_keys=True)

    print(' | '.join(found))
    print(f'{len(catalog)} parts ({len(io_parts)} with process data) -> {out_path}')


if __name__ == '__main__':
    main()
