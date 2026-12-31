import json
import re
from collections.abc import Callable, Sequence

from app.providers.markdown import MarkdownRenderer, count_html_words, count_words
from app.schemas.content_embeds import (
    EMBED_KEY_PATTERN,
    PostContentMode,
    PostEmbedBlock,
    PostRawDocument,
    validate_post_content_consistency,
    validate_unique_embed_keys,
)
from app.services.content_commands import UpdatePostCommand
from app.services.content_errors import ContentValidationError
from app.services.file_tokens import (
    sign_admin_preview_code_urls,
    sign_article_code_render_urls,
)
from app.services.update_commands import is_set

DIV_TAG_PATTERN = re.compile(r"<div\b(?P<attrs>[^>]*)>", re.IGNORECASE)
DATA_EMBED_KEY_ATTR_PATTERN = re.compile(
    r"""\bdata-embed-key\s*=\s*(?:"(?P<dq>[^"]*)"|'(?P<sq>[^']*)')""",
    re.IGNORECASE,
)
CLASS_ATTR_PATTERN = re.compile(
    r"""\bclass\s*=\s*(?:"(?P<dq>[^"]*)"|'(?P<sq>[^']*)')""",
    re.IGNORECASE,
)
EMBED_KEY_RE = re.compile(EMBED_KEY_PATTERN)


def extract_embed_slot_keys(content_html: str) -> list[str]:
    """提取 Markdown 渲染结果中带 data-embed-key 的占位 div key（按出现顺序去重）。"""
    if not content_html or "data-embed-key" not in content_html:
        return []

    keys: list[str] = []
    seen: set[str] = set()
    for tag_match in DIV_TAG_PATTERN.finditer(content_html):
        attrs = tag_match.group("attrs")
        key_match = DATA_EMBED_KEY_ATTR_PATTERN.search(attrs)
        if key_match is None:
            continue
        class_match = CLASS_ATTR_PATTERN.search(attrs)
        if class_match is not None:
            class_value = class_match.group("dq") or class_match.group("sq") or ""
            if "post-embed-slot" not in class_value.split():
                continue
        key = key_match.group("dq") or key_match.group("sq") or ""
        if not EMBED_KEY_RE.fullmatch(key) or key in seen:
            continue
        seen.add(key)
        keys.append(key)
    return keys


def normalize_post_content_mode(value: str | None) -> PostContentMode:
    if value == "html":
        return "html"
    return "markdown"


def serialize_post_embeds(embeds: Sequence[PostEmbedBlock]) -> str | None:
    if not embeds:
        return None
    payload = [item.model_dump(mode="json") for item in embeds]
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":"))


def deserialize_post_embeds(raw: str | None) -> list[PostEmbedBlock]:
    if not raw:
        return []
    parsed = json.loads(raw)
    if not isinstance(parsed, list):
        return []
    return [PostEmbedBlock.model_validate(item) for item in parsed]


def serialize_post_raw_doc(raw_doc: PostRawDocument | None) -> str | None:
    if raw_doc is None:
        return None
    return json.dumps(
        raw_doc.model_dump(mode="json"),
        ensure_ascii=False,
        separators=(",", ":"),
    )


def deserialize_post_raw_doc(raw: str | None) -> PostRawDocument | None:
    if not raw:
        return None
    parsed = json.loads(raw)
    if not isinstance(parsed, dict):
        return None
    return PostRawDocument.model_validate(parsed)


def iter_post_code_texts(
    *,
    embeds: Sequence[PostEmbedBlock],
    raw_doc: PostRawDocument | None,
) -> list[str]:
    texts: list[str] = []
    for embed in embeds:
        if embed.html:
            texts.append(embed.html)
        if embed.css:
            texts.append(embed.css)
    if raw_doc is not None:
        if raw_doc.html:
            texts.append(raw_doc.html)
        if raw_doc.css:
            texts.append(raw_doc.css)
    return texts


def prepare_post_rendered_content(
    *,
    renderer: MarkdownRenderer,
    content_mode: PostContentMode,
    content_md: str,
    embeds: Sequence[PostEmbedBlock],
    raw_doc: PostRawDocument | None,
) -> tuple[str, int]:
    try:
        validate_unique_embed_keys(embeds)
        validate_post_content_consistency(
            content_mode=content_mode,
            content_md=content_md,
            raw_doc=raw_doc,
        )
    except ValueError as exc:
        raise ContentValidationError(str(exc)) from exc

    if content_mode == "html":
        assert raw_doc is not None
        return "", count_html_words(raw_doc.html)
    return renderer.render(content_md), count_words(content_md)


def prepare_post_content_update(
    *,
    post: object,
    command: UpdatePostCommand,
    renderer: MarkdownRenderer,
) -> tuple[str, str, str, int, str | None, str | None] | None:
    if not any(
        is_set(field)
        for field in (
            command.content_mode,
            command.content_md,
            command.embeds,
            command.raw_doc,
        )
    ):
        return None

    if is_set(command.content_mode) and command.content_mode is None:
        raise ContentValidationError("content_mode must not be null")

    current_mode = normalize_post_content_mode(getattr(post, "content_mode", None))
    current_embeds = deserialize_post_embeds(getattr(post, "embeds_json", None))
    current_raw_doc = deserialize_post_raw_doc(getattr(post, "raw_doc_json", None))
    final_mode = (
        command.content_mode
        if is_set(command.content_mode) and command.content_mode is not None
        else current_mode
    )
    final_content_md = (
        (command.content_md or "")
        if is_set(command.content_md)
        else str(getattr(post, "content_md", ""))
    )
    final_embeds = (
        list(command.embeds or ()) if is_set(command.embeds) else current_embeds
    )
    final_raw_doc = (
        command.raw_doc if is_set(command.raw_doc) else current_raw_doc
    )

    rendered_html, word_count = prepare_post_rendered_content(
        renderer=renderer,
        content_mode=final_mode,
        content_md=final_content_md,
        embeds=final_embeds,
        raw_doc=final_raw_doc,
    )
    return (
        final_mode,
        final_content_md,
        rendered_html,
        word_count,
        serialize_post_embeds(final_embeds),
        serialize_post_raw_doc(final_raw_doc),
    )


def sign_public_post_embeds(
    embeds: Sequence[PostEmbedBlock],
    *,
    post_slug: str,
    expires_seconds: int,
    secret_key: str,
) -> list[PostEmbedBlock]:
    return _sign_embeds(
        embeds,
        signer=lambda text: sign_article_code_render_urls(
            text=text,
            post_slug=post_slug,
            expires_seconds=expires_seconds,
            secret_key=secret_key,
        ),
    )


def sign_public_post_raw_doc(
    raw_doc: PostRawDocument | None,
    *,
    post_slug: str,
    expires_seconds: int,
    secret_key: str,
) -> PostRawDocument | None:
    return _sign_raw_doc(
        raw_doc,
        signer=lambda text: sign_article_code_render_urls(
            text=text,
            post_slug=post_slug,
            expires_seconds=expires_seconds,
            secret_key=secret_key,
        ),
    )


def sign_admin_preview_embeds(
    embeds: Sequence[PostEmbedBlock],
    *,
    post_slug: str,
    expires_seconds: int,
    secret_key: str,
) -> list[PostEmbedBlock]:
    return _sign_embeds(
        embeds,
        signer=lambda text: sign_admin_preview_code_urls(
            text=text,
            post_slug=post_slug,
            expires_seconds=expires_seconds,
            secret_key=secret_key,
        ),
    )


def sign_admin_preview_raw_doc(
    raw_doc: PostRawDocument | None,
    *,
    post_slug: str,
    expires_seconds: int,
    secret_key: str,
) -> PostRawDocument | None:
    return _sign_raw_doc(
        raw_doc,
        signer=lambda text: sign_admin_preview_code_urls(
            text=text,
            post_slug=post_slug,
            expires_seconds=expires_seconds,
            secret_key=secret_key,
        ),
    )


def _sign_embeds(
    embeds: Sequence[PostEmbedBlock],
    *,
    signer: Callable[[str], str],
) -> list[PostEmbedBlock]:
    return [
        embed.model_copy(
            update={
                "html": signer(embed.html),
                "css": signer(embed.css),
            },
        )
        for embed in embeds
    ]


def _sign_raw_doc(
    raw_doc: PostRawDocument | None,
    *,
    signer: Callable[[str], str],
) -> PostRawDocument | None:
    if raw_doc is None:
        return None
    return raw_doc.model_copy(
        update={
            "html": signer(raw_doc.html),
            "css": signer(raw_doc.css),
        },
    )
