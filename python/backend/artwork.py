"""Read embedded covers without changing audio files or downloading artwork."""
import base64
from tinytag import TinyTag

def read_artwork(filePath):
    try:
        image=TinyTag.get(filePath,image=True,duration=False).images.any
        if image is None or not image.data or len(image.data)>4*1024*1024:
            return None
        if not (image.data.startswith(b'\xff\xd8\xff') or image.data.startswith(b'\x89PNG\r\n\x1a\n')):
            return None
        return {'data':base64.b64encode(image.data).decode('ascii')}
    except Exception:
        return None
