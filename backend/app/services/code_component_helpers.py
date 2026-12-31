import json
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import datetime

from pydantic import ValidationError

from app.models.content import CodeComponent
from app.schemas.content_embeds import (
    PostCodePayload,
    PostEmbedBlock,
    PostEmbedChrome,
    validate_embed_code_size,
)
from app.services.content_errors import ContentValidationError
from app.services.update_commands import UNSET, UnsetType, is_set

CODE_COMPONENT_KEY_MAX_LENGTH = 48


@dataclass(frozen=True)
class CreateCodeComponentCommand:
    key: str
    title: str
    author_id: int
    description: str | None = None
    category: str | None = None
    chrome: PostEmbedChrome = "card"
    html: str = ""
    css: str = ""
    js: str = ""
    js_module: bool = False
    external_styles: Sequence[str] = field(default_factory=tuple)
    external_scripts: Sequence[str] = field(default_factory=tuple)
    height: int | None = None
    inherit_theme: bool = True


@dataclass(frozen=True)
class UpdateCodeComponentCommand:
    key: str | None | UnsetType = UNSET
    title: str | None | UnsetType = UNSET
    description: str | None | UnsetType = UNSET
    category: str | None | UnsetType = UNSET
    chrome: PostEmbedChrome | None | UnsetType = UNSET
    html: str | None | UnsetType = UNSET
    css: str | None | UnsetType = UNSET
    js: str | None | UnsetType = UNSET
    js_module: bool | None | UnsetType = UNSET
    external_styles: Sequence[str] | None | UnsetType = UNSET
    external_scripts: Sequence[str] | None | UnsetType = UNSET
    height: int | None | UnsetType = UNSET
    inherit_theme: bool | None | UnsetType = UNSET


@dataclass(frozen=True)
class AdminCodeComponentRead:
    id: int
    key: str
    title: str
    description: str | None
    category: str | None
    chrome: PostEmbedChrome
    html: str
    css: str
    js: str
    js_module: bool
    external_styles: list[str]
    external_scripts: list[str]
    height: int | None
    inherit_theme: bool
    author_id: int
    usage_count: int
    created_at: datetime | None
    updated_at: datetime | None


def deleted_component_key(key: str, component_id: int) -> str:
    suffix = f"-deleted-{component_id}"
    max_prefix = max(0, CODE_COMPONENT_KEY_MAX_LENGTH - len(suffix))
    return f"{key[:max_prefix]}{suffix}"[:CODE_COMPONENT_KEY_MAX_LENGTH]


def normalize_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped or None


def require_non_empty_title(value: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise ContentValidationError("title must not be empty")
    return stripped


def normalize_chrome(value: str | None) -> PostEmbedChrome:
    return "bare" if value == "bare" else "card"


def reject_null_required_fields(command: UpdateCodeComponentCommand) -> None:
    non_nullable = (
        ("key", command.key),
        ("title", command.title),
        ("chrome", command.chrome),
        ("html", command.html),
        ("css", command.css),
        ("js", command.js),
        ("js_module", command.js_module),
        ("external_styles", command.external_styles),
        ("external_scripts", command.external_scripts),
        ("inherit_theme", command.inherit_theme),
    )
    for field_name, field_value in non_nullable:
        if is_set(field_value) and field_value is None:
            raise ContentValidationError(f"{field_name} must not be null")


def validate_code_payload(
    *,
    html: str,
    css: str,
    js: str,
    js_module: bool,
    external_styles: list[str],
    external_scripts: list[str],
    height: int | None,
    inherit_theme: bool,
) -> PostCodePayload:
    try:
        payload = PostCodePayload.model_validate(
            {
                "html": html,
                "css": css,
                "js": js,
                "js_module": js_module,
                "external_styles": external_styles,
                "external_scripts": external_scripts,
                "height": height,
                "inherit_theme": inherit_theme,
            },
        )
        validate_embed_code_size(html=payload.html, css=payload.css, js=payload.js)
        return payload
    except (ValidationError, ValueError) as exc:
        raise ContentValidationError(str(exc)) from exc


def merge_and_validate_payload(
    current: PostCodePayload,
    command: UpdateCodeComponentCommand,
) -> PostCodePayload:
    html = (
        command.html
        if is_set(command.html) and command.html is not None
        else current.html
    )
    css = (
        command.css
        if is_set(command.css) and command.css is not None
        else current.css
    )
    js = (
        command.js
        if is_set(command.js) and command.js is not None
        else current.js
    )
    js_module = (
        command.js_module
        if is_set(command.js_module) and command.js_module is not None
        else current.js_module
    )
    external_styles = (
        list(command.external_styles)
        if is_set(command.external_styles) and command.external_styles is not None
        else list(current.external_styles)
    )
    external_scripts = (
        list(command.external_scripts)
        if is_set(command.external_scripts) and command.external_scripts is not None
        else list(current.external_scripts)
    )
    height = command.height if is_set(command.height) else current.height
    inherit_theme = (
        command.inherit_theme
        if is_set(command.inherit_theme) and command.inherit_theme is not None
        else current.inherit_theme
    )
    return validate_code_payload(
        html=html,
        css=css,
        js=js,
        js_module=js_module,
        external_styles=external_styles,
        external_scripts=external_scripts,
        height=height,
        inherit_theme=inherit_theme,
    )


def serialize_code_payload(payload: PostCodePayload) -> str:
    return json.dumps(
        payload.model_dump(mode="json"),
        ensure_ascii=False,
        separators=(",", ":"),
    )


def deserialize_code_payload(raw: str) -> PostCodePayload:
    parsed = json.loads(raw)
    return PostCodePayload.model_validate(parsed)


def extract_local_embed_keys(embeds_json: str | None) -> set[str]:
    if not embeds_json:
        return set()
    try:
        parsed = json.loads(embeds_json)
    except json.JSONDecodeError:
        return set()
    if not isinstance(parsed, list):
        return set()
    return {
        item["key"]
        for item in parsed
        if isinstance(item, dict) and isinstance(item.get("key"), str)
    }


def to_admin_read(
    component: CodeComponent,
    *,
    usage_count: int,
    key_override: str | None = None,
) -> AdminCodeComponentRead:
    payload = deserialize_code_payload(component.payload_json)
    return AdminCodeComponentRead(
        id=component.id,
        key=key_override if key_override is not None else component.key,
        title=component.title,
        description=component.description,
        category=component.category,
        chrome=normalize_chrome(component.chrome),
        html=payload.html,
        css=payload.css,
        js=payload.js,
        js_module=payload.js_module,
        external_styles=list(payload.external_styles),
        external_scripts=list(payload.external_scripts),
        height=payload.height,
        inherit_theme=payload.inherit_theme,
        author_id=component.author_id,
        usage_count=usage_count,
        created_at=component.created_at,
        updated_at=component.updated_at,
    )


def to_post_embed_block(component: CodeComponent) -> PostEmbedBlock:
    payload = deserialize_code_payload(component.payload_json)
    return PostEmbedBlock(
        key=component.key,
        title=component.title,
        chrome=normalize_chrome(component.chrome),
        html=payload.html,
        css=payload.css,
        js=payload.js,
        js_module=payload.js_module,
        external_styles=list(payload.external_styles),
        external_scripts=list(payload.external_scripts),
        height=payload.height,
        inherit_theme=payload.inherit_theme,
    )
