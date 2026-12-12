import csv
import io
import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from craterelay.csv_import import parse_csv


class CsvImportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.file = Path(self.temp.name) / 'My Crate.csv'

    def tearDown(self):
        self.temp.cleanup()

    def test_browser_export_preserves_paths_raw_fields_and_quoted_titles(self):
        source = 'Title,Artist,Remix,Length,Bpm,Key,File Path\n"Light, Again",Artist,Club Edit,04:12,123.5,8A,D:\\Music\\song.mp3\n'
        self.file.write_text(source, encoding='utf-8-sig')
        before = self.file.read_bytes()
        tracks, lists, _ = parse_csv(self.file, [{'from': 'D:/Music', 'to': '/Volumes/Music'}])
        self.assertEqual(tracks[0]['title'], 'Light, Again (Club Edit)')
        self.assertEqual(tracks[0]['duration'], 252)
        self.assertEqual(tracks[0]['path'], '/Volumes/Music/song.mp3')
        self.assertEqual(tracks[0]['bpm'], 123.5)
        self.assertEqual(tracks[0]['raw']['csv']['Key'], '8A')
        self.assertEqual(lists[0]['trackIds'], [tracks[0]['id']])
        self.assertEqual(self.file.read_bytes(), before)

    def test_utf16_semicolon_decimal_comma_and_duplicate_paths(self):
        self.file.write_text('Title;Length;BPM;Path\nOne;1:02:03;123,5;/a.mp3\nTwo;2:00;120;/a.mp3\nMissing;3:00;122;\n', encoding='utf-16')
        tracks, _, notes = parse_csv(self.file, [])
        self.assertEqual(len(tracks), 1)
        self.assertEqual(tracks[0]['duration'], 3723)
        self.assertEqual(tracks[0]['bpm'], 123.5)
        self.assertTrue(any('duplicate' in n for n in notes))
        self.assertTrue(any('without a file path' in n for n in notes))

    def test_missing_path_header_is_actionable(self):
        self.file.write_text('Title,BPM\nTest,120\n')
        with self.assertRaisesRegex(ValueError, 'File Path'):
            parse_csv(self.file, [])

    def test_unknowns_are_not_guessed(self):
        self.file.write_text('File Path,Length,BPM,Key\n/music/a.mp3,3:99,nan,\n')
        tracks, _, _ = parse_csv(self.file, [])
        self.assertIsNone(tracks[0]['duration'])
        self.assertIsNone(tracks[0]['bpm'])
        self.assertEqual(tracks[0]['key'], '')
        self.assertEqual(len(tracks[0]['warnings']), 3)

    def test_catalog_import_is_atomic_and_rejects_empty_csv(self):
        from craterelay.catalog import Catalog
        catalog = Catalog(Path(self.temp.name) / 'catalog.sqlite')
        try:
            self.file.write_text('File Path,Length,BPM\n/music/a.mp3,180,120\n')
            data = catalog.import_library(str(self.file))
            self.assertEqual(data['report']['tracks'], 1)
            self.assertEqual(data['report']['format'], 'CSV')
            self.file.write_text('Title,BPM\nTest,120\n')
            with self.assertRaises(ValueError): catalog.import_library(str(self.file))
            self.assertEqual(catalog.load()['tracks'], data['tracks'])
        finally:
            catalog.db.close()
