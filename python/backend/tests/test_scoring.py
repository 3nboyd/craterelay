"""three main checks for scoring.py."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from scoring import key_cost, transition_cost
from backend.tests.helpers import song


class ScoringTests(unittest.TestCase):
    def test_same_key_has_zero_penalty(self):
        cost, relation = key_cost((7, 'major'), (7, 'major'))

        self.assertEqual(cost, 0)
        self.assertEqual(relation, 'same key')

        # changing only the genre should not change a transition's score.
        first = song('a', 120)
        second = song('b', 120)
        options = {'transition': 'Blend', 'allowSemitoneShift': False}
        before = transition_cost(first, second, 0, options)
        second['genre'] = 'Rock'
        self.assertEqual(transition_cost(first, second, 0, options), before)

    def test_related_keys_have_small_penalties(self):
        # g major to e minor shares all seven scale notes.
        relative_cost, _ = key_cost((7, 'major'), (4, 'minor'))
        # g major to d major shares six of the seven notes.
        neighbor_cost, _ = key_cost((7, 'major'), (2, 'major'))

        self.assertEqual(relative_cost, 1)
        self.assertEqual(neighbor_cost, 2)

    def test_half_time_matches_without_changing_key(self):
        options = {'transition': 'Blend', 'allowSemitoneShift': False}
        edge = transition_cost(song('a', 128), song('b', 64), 0, options)

        self.assertEqual(edge['tempoRatio'], 2)
        self.assertEqual(edge['tempoCost'], 0)
        self.assertEqual(edge['semitones'], 0)
