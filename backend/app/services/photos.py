"""Photo uploads: size-capped read, decode with Pillow, re-encode to WebP without metadata."""

import warnings
from io import BytesIO

from fastapi import UploadFile
from PIL import Image, ImageOps

from ..errors import ApiError

Image.MAX_IMAGE_PIXELS = 40_000_000  # decompression-bomb guard
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_SIDE = 2400


async def read_capped(upload: UploadFile, max_bytes: int) -> bytes:
    buf = bytearray()
    while chunk := await upload.read(64 * 1024):
        buf += chunk
        if len(buf) > max_bytes:
            raise ApiError(413, "payload_too_large", f"Photos must be under {max_bytes // 2**20} MB")
    return bytes(buf)


def process(data: bytes) -> tuple[bytes, int, int]:
    """Validate an image and return (webp_bytes, width, height). Strips EXIF/GPS."""
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(data)) as probe:
                fmt = probe.format
                probe.verify()
            if fmt not in ALLOWED_FORMATS:
                raise ApiError(415, "unsupported_media_type", "Upload a JPEG, PNG or WebP image")
            with Image.open(BytesIO(data)) as im:
                im = ImageOps.exif_transpose(im)
                im.thumbnail((MAX_SIDE, MAX_SIDE))
                if im.mode not in ("RGB", "RGBA"):
                    im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
                out = BytesIO()
                im.save(out, "WEBP", quality=82, method=4)
                return out.getvalue(), im.width, im.height
    except ApiError:
        raise
    except Exception as exc:
        raise ApiError(415, "unsupported_media_type", "That file is not a valid image") from exc

