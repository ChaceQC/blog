import re
from collections.abc import Sequence
from datetime import UTC, datetime

from app.core.auth import utc_now
from app.schemas.content_embeds import PostEmbedBlock, PostRawDocument
from app.services.content_embeds import iter_post_code_texts


def build_post_file_usages(
    *,
    content_md: str,
    cover_file_id: int | None,
    embeds: Sequence[PostEmbedBlock] = (),
    raw_doc: PostRawDocument | None = None,
) -> list[tuple[int, str]]:
    usages: list[tuple[int, str]] = []
    if cover_file_id is not None:
        usages.append((cover_file_id, "cover"))

    sources = [content_md, *iter_post_code_texts(embeds=embeds, raw_doc=raw_doc)]
    for source in sources:
        for file_id in extract_post_body_file_ids(source):
            usages.append((file_id, "post_body"))

    seen: set[tuple[int, str]] = set()
    deduped: list[tuple[int, str]] = []
    for usage in usages:
        if usage not in seen:
            seen.add(usage)
            deduped.append(usage)
    return deduped


def extract_post_body_file_ids(content_md: str) -> list[int]:
    pattern = re.compile(
        r"/?api/public/posts/[a-z0-9][a-z0-9_-]*/files/(?P<file_id>\d+)/render",
    )
    return [int(match.group("file_id")) for match in pattern.finditer(content_md)]


def _as_utc_aware(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def normalize_published_at(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value
    return value.astimezone(UTC)


def is_scheduled_post_due(
    *,
    status: str,
    published_at: datetime | None,
    now: datetime,
) -> bool:
    if status != "scheduled" or published_at is None:
        return False
    return _as_utc_aware(published_at) <= _as_utc_aware(now)


def effective_post_status(
    *,
    status: str,
    published_at: datetime | None,
    now: datetime,
) -> str:
    if is_scheduled_post_due(status=status, published_at=published_at, now=now):
        return "published"
    return status


def published_at_for_status(
    *,
    status: str,
    requested_at: datetime | None,
) -> datetime | None:
    if status == "published":
        return normalize_published_at(requested_at) or utc_now()
    if status == "scheduled":
        return normalize_published_at(requested_at)
    return None


def normalize_labels(labels: Sequence[str]) -> list[str]:
    normalized: list[str] = []
    seen: set[str] = set()
    for label in labels:
        value = label.strip()
        key = value.casefold()
        if not value or key in seen:
            continue
        seen.add(key)
        normalized.append(value[:64])
    return normalized
