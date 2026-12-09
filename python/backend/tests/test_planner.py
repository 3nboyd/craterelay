"""three main checks for planner.py."""

import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from planner import generate_plan
from backend.tests.helpers import song, request


class PlannerTests(unittest.TestCase):
    def test_orders_songs_without_repeats(self):
        # a starts first, then c is a closer tempo match than b.
        original = request([song('a', 120), song('b', 130), song('c', 121)])
        before = copy.deepcopy(original)
        result = generate_plan(original)

        self.assertEqual(result['order'], ['a', 'c', 'b'])
        self.assertEqual(len(set(result['order'])), 3)
        self.assertEqual(original, before)  # do not change the input

    def test_keeps_a_locked_pair_together(self):
        options = request([song('a', 120), song('b', 128), song('c', 121)])
        options['blocks'] = [['a', 'b'], ['c']]
        result = generate_plan(options)

        # b should be directly after a, wherever the pair ends up.
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(result['order'].index('b'), result['order'].index('a') + 1)

    def test_reports_failure_when_songs_run_out(self):
        # ask for three songs when only two are available.
        result = generate_plan(request([song('a'), song('b')], count=3))

        self.assertEqual(result['status'], 'greedy_dead_end')
        self.assertNotIn('order', result)
