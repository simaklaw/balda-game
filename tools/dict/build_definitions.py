#!/usr/bin/env python3
"""Build a compact, deterministic local definitions fallback for Balda.

Input: tools/dict/sources/efremova_definitions.json (provided Russian-Nouns archive)
Output: client/public/dict/definitions.json and DEFINITIONS-MANIFEST.json

Run `python3 -I tools/dict/build_definitions.py` to write outputs, or add `--check`
to fail if committed generated files are not byte-for-byte reproducible.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import unicodedata
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "tools/dict/sources/efremova_definitions.json"
WORDS = ROOT / "client/public/dict/words.txt"
OUT_DIR = ROOT / "client/public/dict"
OUT_JSON = OUT_DIR / "definitions.json"
OUT_MANIFEST = OUT_DIR / "DEFINITIONS-MANIFEST.json"
MAX_DEFINITIONS_PER_WORD = 8
MAX_DEFINITION_LENGTH = 350
WORD_RE = re.compile(r"^[а-яе]{2,15}$")


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def normalize(word: str) -> str:
    return unicodedata.normalize("NFC", word.strip().lower().replace("ё", "е"))


def clean_definition(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    text = " ".join(value.split())
    if not text:
        return None
    if len(text) > MAX_DEFINITION_LENGTH:
        prefix = text[: MAX_DEFINITION_LENGTH - 1]
        shortened = prefix.rsplit(" ", 1)[0].rstrip() or prefix.rstrip()
        text = shortened + "…"
    return text


def extract_definition_values(record: Any) -> list[str]:
    """Support both string values and the known JSON record shapes."""
    candidates: list[Any] = []
    if isinstance(record, str):
        candidates.append(record)
    elif isinstance(record, dict):
        for key in ("definition", "definitions", "description", "meaning", "text", "value"):
            if key in record:
                value = record[key]
                candidates.extend(value if isinstance(value, list) else [value])
    elif isinstance(record, list):
        candidates.extend(record)

    result: list[str] = []
    for candidate in candidates:
        if isinstance(candidate, dict):
            candidate = next((candidate.get(k) for k in ("definition", "description", "meaning", "text", "value")
                              if isinstance(candidate.get(k), str)), None)
        cleaned = clean_definition(candidate)
        if cleaned and cleaned not in result:
            result.append(cleaned)
    return result


def compile_definitions(words: list[str], source: dict[str, Any]) -> dict[str, list[str]]:
    """Normalize source headwords and merge distinct variants without loss."""
    source_index: dict[str, list[str]] = {}
    for headword, record in source.items():
        if not isinstance(headword, str):
            continue
        key = normalize(headword)
        values = extract_definition_values(record)
        if not key or not values:
            continue
        merged = source_index.setdefault(key, [])
        for definition in values:
            if definition not in merged:
                merged.append(definition)

    output: dict[str, list[str]] = {}
    for raw_word in words:
        word = normalize(raw_word)
        if not WORD_RE.fullmatch(word):
            raise ValueError(f"Invalid normalized game word: {raw_word!r}")
        definitions = source_index.get(word, [])
        if definitions:
            # Keep a bounded payload; all normalisation-distinct variants are kept
            # unless the source has more than this documented safety cap.
            output[word] = definitions[:MAX_DEFINITIONS_PER_WORD]
    return dict(sorted(output.items()))


def build() -> tuple[bytes, bytes, dict[str, Any]]:
    source_bytes = SOURCE.read_bytes()
    source_data = json.loads(source_bytes)
    if not isinstance(source_data, dict):
        raise ValueError("Definitions source must be a JSON object keyed by headword")
    words_bytes = WORDS.read_bytes()
    words = [line for line in words_bytes.decode("utf-8").splitlines() if line]
    if words != sorted(set(words)):
        raise ValueError("Game words must be sorted and unique before definitions can be generated")

    definitions = compile_definitions(words, source_data)
    output_bytes = (json.dumps(definitions, ensure_ascii=False, sort_keys=True,
                               separators=(",", ":")) + "\n").encode("utf-8")
    manifest = {
        "schemaVersion": 1,
        "source": {
            "name": "Russian-Nouns / Efremova definitions",
            "url": "https://github.com/Harrix/Russian-Nouns",
            "archiveMember": "Russian-Nouns-main/dist/russian_nouns_with_definition.json",
            "rightsStatus": "Use and redistribution permission confirmed by project owner; see NOTICE.md and LICENSE-DATA.",
            "sha256": sha256(source_bytes),
            "bytes": len(source_bytes),
        },
        "normalization": "lowercase; ё → е; NFC-equivalent Russian headwords are merged by normalized key",
        "limits": {
            "maxDefinitionsPerWord": MAX_DEFINITIONS_PER_WORD,
            "maxDefinitionLength": MAX_DEFINITION_LENGTH,
            "truncationSuffix": "…",
        },
        "counts": {
            "gameWords": len(words),
            "wordsWithDefinitions": len(definitions),
            "coverageRatio": round(len(definitions) / len(words), 6) if words else 0,
            "definitionVariants": sum(len(items) for items in definitions.values()),
            "wordsWithMultipleDefinitions": sum(1 for items in definitions.values() if len(items) > 1),
        },
        "output": {
            "file": "definitions.json",
            "sha256": sha256(output_bytes),
            "bytes": len(output_bytes),
        },
    }
    manifest_bytes = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    return output_bytes, manifest_bytes, manifest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="check generated files without changing them")
    args = parser.parse_args()
    output, manifest_bytes, manifest = build()
    if args.check:
        failed = False
        for path, expected in ((OUT_JSON, output), (OUT_MANIFEST, manifest_bytes)):
            if not path.exists() or path.read_bytes() != expected:
                print(f"STALE or missing generated file: {path.relative_to(ROOT)}", file=sys.stderr)
                failed = True
        if failed:
            return 1
        print(f"definitions OK: {manifest['counts']['wordsWithDefinitions']}/{manifest['counts']['gameWords']} game words; "
              f"{manifest['output']['bytes']} bytes; sha256 {manifest['output']['sha256'][:12]}")
        return 0

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_bytes(output)
    OUT_MANIFEST.write_bytes(manifest_bytes)
    print(f"definitions.json: {manifest['counts']['wordsWithDefinitions']}/{manifest['counts']['gameWords']} game words; "
          f"{manifest['output']['bytes']} bytes; sha256 {manifest['output']['sha256'][:12]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
