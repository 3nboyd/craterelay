"""music key labels and lookup tables used by the planner.

this is supporting data cleanup, so the video can stay focused on planner.py.
parse_key gives us a numeric key, and key_name makes a display label again.
"""


# turn different key labels into something we can compare
def parse_key(text):
    # use pitch numbers 0 through 11, starting at c. c# and db both become 1.
    # a parsed key is a tuple: (pitch_number, 'major' or 'minor').
    # None means the tag was missing or we could not understand it.
    if not text:
        return None
    text = str(text).strip()
    text = text.replace('♯', '#').replace('♭', 'b')
    if len(text) == 0:
        return None

    # dj software also uses camelot labels like 8a and 8b.
    # these lists are a lookup table for that labeling system, not something
    # the search calculates. a is minor and b is major.
    camelot_number = text[:-1]  # everything except the final letter
    camelot_mode = text[-1].upper()  # final a/b letter, ignoring capitalization
    valid_numbers = ('1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12')
    if camelot_number in valid_numbers and camelot_mode in ('A', 'B', 'D', 'M'):
        minor_pitches = [8, 3, 10, 5, 0, 7, 2, 9, 4, 11, 6, 1]
        major_pitches = [11, 6, 1, 8, 3, 10, 5, 0, 7, 2, 9, 4]
        index = int(camelot_number) - 1  # labels start at 1; list indices start at 0
        # OpenKey starts at C major / A minor (1d / 1m), seven
        # Camelot positions after its numeric label, wrapping at twelve.
        if camelot_mode in ('D','M'):
            index = (int(camelot_number) + 6) % 12
        if camelot_mode in ('A','M'):
            return (minor_pitches[index], 'minor')
        return (major_pitches[index], 'major')

    # for regular names, read the note, then an optional sharp/flat,
    # then an optional major/minor label. this avoids a regular expression.
    notes = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
    note = text[0].upper()
    if note not in notes:
        return None
    pitch = notes[note]
    rest = text[1:]  # read what comes after the note letter

    if rest.startswith('#'):
        pitch += 1
        rest = rest[1:]
    elif rest.startswith('b'):
        pitch -= 1
        rest = rest[1:]

    # spaces before the mode are fine, like 'c minor'. an unrecognized
    # ending should stay unknown instead of silently becoming a major key.
    rest = rest.lstrip()
    if rest in ('m', 'min', 'minor'):
        mode = 'minor'
    elif rest in ('', 'maj', 'major'):
        mode = 'major'
    else:
        return None

    # % 12 wraps around the octave. for example, cb becomes b (11).
    return (pitch % 12, mode)


def key_name(key, shift=0):
    # turn the numeric key back into a label for the app to display.
    if key is None:
        return ''
    pitch, mode = key
    names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
    name = names[(pitch + shift) % 12]
    if mode == 'minor':
        name += 'm'
    return name


