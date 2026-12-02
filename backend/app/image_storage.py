"""Проверка, нормализация и безопасное сохранение загруженных фото товаров."""

from io import BytesIO
from pathlib import Path
import uuid
import warnings

from PIL import Image, ImageOps, UnidentifiedImageError

from .database import BASE_DIR

MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_IMAGE_PIXELS = 25_000_000
IMAGE_DIR = BASE_DIR / "static" / "images"
ALLOWED_FORMATS = ("JPEG", "PNG", "WEBP")
EXTENSIONS = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp"}


class ImageUploadError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code


def _normalize_image(data: bytes) -> tuple[bytes, str]:
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(data), formats=ALLOWED_FORMATS) as source:
                image_format = source.format
                width, height = source.size
                if width < 1 or height < 1 or width * height > MAX_IMAGE_PIXELS:
                    raise ImageUploadError(413, "Размеры изображения слишком велики")
                source.verify()

            # verify() проверяет структуру файла; повторное открытие и load()
            # декодируют пиксели, чтобы не принять файл с повреждённым телом.
            with Image.open(BytesIO(data), formats=ALLOWED_FORMATS) as source:
                source.load()
                image = ImageOps.exif_transpose(source).copy()
                has_alpha = "A" in image.getbands() or image.info.get("transparency") is not None
                if image_format == "JPEG":
                    image = image.convert("RGB")
                else:
                    image = image.convert("RGBA" if has_alpha else "RGB")
                image.info.clear()

                output = BytesIO()
                options = {"quality": 88, "optimize": True} if image_format == "JPEG" else {"optimize": True}
                if image_format == "WEBP":
                    options["method"] = 4
                image.save(output, format=image_format, **options)
                normalized = output.getvalue()
    except ImageUploadError:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise ImageUploadError(413, "Изображение слишком большое") from None
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError):
        raise ImageUploadError(415, "Файл повреждён или не является JPEG, PNG либо WEBP") from None

    if len(normalized) > MAX_IMAGE_BYTES:
        raise ImageUploadError(413, "После обработки изображение превышает лимит 8 МБ")
    return normalized, EXTENSIONS[image_format]


def store_image(data: bytes) -> str:
    """Проверяет фактический формат и записывает уникальный очищенный файл."""
    if not data:
        raise ImageUploadError(400, "Выбран пустой файл")
    if len(data) > MAX_IMAGE_BYTES:
        raise ImageUploadError(413, "Максимальный размер изображения — 8 МБ")

    normalized, extension = _normalize_image(data)
    IMAGE_DIR.mkdir(parents=True, exist_ok=True)

    # Режим xb создаёт файл только если имени ещё нет, исключая перезапись.
    for _attempt in range(3):
        filename = f"product_{uuid.uuid4().hex}{extension}"
        destination: Path = IMAGE_DIR / filename
        try:
            with destination.open("xb") as output_file:
                output_file.write(normalized)
            return f"/static/images/{filename}"
        except FileExistsError:
            continue
        except OSError as error:
            try:
                destination.unlink(missing_ok=True)
            except OSError:
                pass
            raise ImageUploadError(500, "Не удалось сохранить изображение на сервере") from error
    raise ImageUploadError(500, "Не удалось создать уникальное имя файла")
