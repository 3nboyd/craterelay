"""three main checks for rules.py."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from rules import try_block, goal_reached
from backend.tests.helpers import song, request, empty_state


class RulesTests(unittest.TestCase):
    def test_rejects_a_song_that_was_already_used(self):
        track = song('a')
        state = empty_state()
        state.update(order=['a'], used={'a'}, steps=[{'semitones': 0}], seconds=180)
        result = try_block(['a'], state, {'a': track}, request([track]))

        self.assertIsNone(result)

    def test_respects_a_pinned_opener(self):
        tracks = [song('a'), song('b')]
        by_id = {track['id']: track for track in tracks}
        options = request(tracks)
        options['fixed'] = {0: 'b'}
        options['fixedByTrack'] = {'b': 0}

        # only b is allowed in the first position.
        self.assertIsNone(try_block(['a'], empty_state(), by_id, options))
        self.assertIsNotNone(try_block(['b'], empty_state(), by_id, options))

    def test_goal_requires_the_must_play_song(self):
        options = request([song('a'), song('b'), song('c')], count=2)
        options['required'] = ['c']
        state = empty_state()
        state.update(order=['a', 'b'], used={'a', 'b'})
        self.assertFalse(goal_reached(state, options))

        # the count was right before, but the required song was missing.
        state.update(order=['a', 'c'], used={'a', 'c'})
        self.assertTrue(goal_reached(state, options))
