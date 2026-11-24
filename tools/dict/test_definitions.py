"""Unit tests for deterministic local definition compilation."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_definitions import compile_definitions


class CompileDefinitions(unittest.TestCase):
    def test_merges_yo_e_collisions_without_losing_distinct_definitions(self):
        source = {
            "ёж": {"definition": "Небольшое животное."},
            "еж": {"definition": "Устаревшая мера длины."},
        }
        self.assertEqual(
            compile_definitions(["еж"], source),
            {"еж": ["Небольшое животное.", "Устаревшая мера длины."]},
        )

    def test_normalizes_decomposed_unicode_headwords(self):
        source = {"йка": {"definition": "Толкование."}}
        self.assertEqual(compile_definitions(["и\u0306ка"], source), {"йка": ["Толкование."]})

    def test_supports_definition_lists_and_deduplicates_exact_duplicates(self):
        source = {"слово": {"definitions": ["Первое значение", "Второе значение", "Первое значение"]}}
        self.assertEqual(
            compile_definitions(["слово"], source),
            {"слово": ["Первое значение", "Второе значение"]},
        )

    def test_ignores_empty_and_malformed_definitions(self):
        source = {"слово": {"definition": "   "}, "другое": {"definition": 42}}
        self.assertEqual(compile_definitions(["слово", "другое"], source), {})

    def test_caps_pathological_variant_count_and_text_length(self):
        source = {"слово": {"definitions": [f"Значение {i}" for i in range(12)]}}
        result = compile_definitions(["слово"], source)
        self.assertEqual(len(result["слово"]), 8)

        long_source = {"слово": {"definition": ("длинное значение " * 40)}}
        clipped = compile_definitions(["слово"], long_source)["слово"][0]
        self.assertLessEqual(len(clipped), 350)
        self.assertTrue(clipped.endswith("…"))

        unspaced = compile_definitions(["слово"], {"слово": {"definition": "д" * 400}})["слово"][0]
        self.assertEqual(len(unspaced), 350)
        self.assertEqual(unspaced[-1], "…")

    def test_rejects_invalid_game_word_input(self):
        with self.assertRaises(ValueError):
            compile_definitions(["bad-word"], {})


if __name__ == "__main__":
    unittest.main()
