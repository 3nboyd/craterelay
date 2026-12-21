"""Store only the metadata consumed by the import adapters."""
from pathlib import Path
from shutil import copyfile, rmtree
from stat import S_ISREG

from .native_import import MAX_BYTES, check_sqlite_journal

MAX_FILES = 5000
MAX_SNAPSHOT_BYTES = 1024**3


def virtualdj_lists(file):
    for folder in (file.parent / 'MyLists', file.parent / 'VirtualDJ' / 'MyLists'):
        if folder.is_dir() and not folder.is_symlink():
            return folder
    return None


def revision(file):
    info = file.lstat()
    if not S_ISREG(info.st_mode):
        raise ValueError('Choose regular files for the library and its lists.')
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


def copy_source(file, lists, native, destination):
    """Copy the selected sources and reject a changing snapshot."""
    vendor_folder = {
        'Serato': Path('_Serato_'),
        'Serato 4': Path('_Serato_/Library'),
        'Engine DJ': Path('Engine Library/Database2'),
        'Rekordbox USB': Path('PIONEER/rekordbox'),
    }.get(native, Path('.'))
    database = vendor_folder / file.name
    companions = {}
    if native == 'Serato':
        crates = file.parent / 'Subcrates'
        if crates.is_dir() and not crates.is_symlink():
            companions = {
                item: vendor_folder / 'Subcrates' / item.name for item in crates.glob('*.crate')
                if item.is_file() and not item.is_symlink() and not item.name.startswith('._')
            }
    elif lists is not None:
        companions = {
            item: Path('MyLists') / item.relative_to(lists) for item in lists.rglob('*.vdjfolder')
            if item.is_file() and not item.is_symlink() and not item.name.startswith('._')
        }
    directories = []
    if lists is not None:
        directories = [
            directory.relative_to(lists) for directory in lists.rglob('*.subfolders')
            if directory.is_dir() and not directory.is_symlink()
        ]
    if max(len(companions), len(directories)) > MAX_FILES:
        raise ValueError('Library exceeds 5,000 companion lists or folders.')

    inputs = {**companions, file: database}
    initial = {item: revision(item) for item in inputs}
    if sum(info[2] for info in initial.values()) > MAX_SNAPSHOT_BYTES:
        raise ValueError('Library snapshot exceeds 1 GB.')
    sqlite_source = native in {'Engine DJ', 'Serato 4'}
    if any(info[2] > MAX_BYTES for item, info in initial.items() if not sqlite_source or item != file):
        raise ValueError('Library file or list exceeds 64 MB.')

    if sqlite_source:
        check_sqlite_journal(file)
    destination.mkdir(parents=True, exist_ok=False)
    try:
        for rel in directories:
            (destination / 'MyLists' / rel).mkdir(parents=True, exist_ok=True)
        for item, relative in inputs.items():
            copy = destination / relative
            copy.parent.mkdir(parents=True, exist_ok=True)
            copyfile(item, copy)
        if sqlite_source:
            check_sqlite_journal(file)
        if any(revision(item) != initial[item] for item in inputs):
            raise ValueError('Library changed while it was being copied. Try again when it is stable.')
    except Exception:
        rmtree(destination)
        raise
    return destination / database, destination / 'MyLists' if lists is not None else None
