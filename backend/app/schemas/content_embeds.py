from collections.abc import Sequence
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.url_validation import validate_https_resource_url

PostContentMode = Literal["markdown", "html"]
PostEmbedChrome = Literal["card", "bare"]
EMBED_KEY_PATTERN = r"^[a-z0-9][a-z0-9_-]{0,47}$"
POST_EMBED_MAX_CODE_LENGTH = 100_000
EMBED_BLOCK_MAX_CODE_LENGTH = POST_EMBED_MAX_CODE_LENGTH
POST_RAW_DOC_MAX_CODE_LENGTH = 300_000
POST_EMBEDS_MAX_COUNT = 20
POST_EXTERNAL_RESOURCES_MAX_COUNT = 12


def validate_embed_code_size(*, html: str, css: str, js: str) -> None:
    total_length = len(html) + len(css) + len(js)
    if total_length > EMBED_BLOCK_MAX_CODE_LENGTH:
        raise ValueError(
            f"embed code length must not exceed {EMBED_BLOCK_MAX_CODE_LENGTH}",
        )


class PostCodePayload(BaseModel):
    html: str = ""
    css: str = ""
    js: str = ""
    js_module: bool = False
    external_styles: list[str] = Field(
        default_factory=list,
        max_length=POST_EXTERNAL_RESOURCES_MAX_COUNT,
    )
    external_scripts: list[str] = Field(
        default_factory=list,
        max_length=POST_EXTERNAL_RESOURCES_MAX_COUNT,
    )
    height: int | None = Field(default=None, ge=80, le=4000)
    inherit_theme: bool = True

    model_config = ConfigDict(extra="forbid")

    @field_validator("external_styles", "external_scripts")
    @classmethod
    def validate_external_urls(cls, urls: list[str]) -> list[str]:
        return [validate_https_resource_url(item) for item in urls]


class PostEmbedBlock(PostCodePayload):
    key: str = Field(min_length=1, max_length=48, pattern=EMBED_KEY_PATTERN)
    title: str = Field(min_length=1, max_length=120)
    chrome: PostEmbedChrome = "card"

    @model_validator(mode="after")
    def validate_code_size(self) -> "PostEmbedBlock":
        validate_embed_code_size(html=self.html, css=self.css, js=self.js)
        return self


class CodeComponentCreateRequest(PostCodePayload):
    key: str = Field(min_length=1, max_length=48, pattern=EMBED_KEY_PATTERN)
    title: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=255)
    category: str | None = Field(default=None, max_length=64)
    chrome: PostEmbedChrome = "card"

    @model_validator(mode="after")
    def validate_code_size(self) -> "CodeComponentCreateRequest":
        validate_embed_code_size(html=self.html, css=self.css, js=self.js)
        return self


class CodeComponentUpdateRequest(BaseModel):
    key: str | None = Field(
        default=None,
        min_length=1,
        max_length=48,
        pattern=EMBED_KEY_PATTERN,
    )
    title: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=255)
    category: str | None = Field(default=None, max_length=64)
    chrome: PostEmbedChrome | None = None
    html: str | None = None
    css: str | None = None
    js: str | None = None
    js_module: bool | None = None
    external_styles: list[str] | None = Field(
        default=None,
        max_length=POST_EXTERNAL_RESOURCES_MAX_COUNT,
    )
    external_scripts: list[str] | None = Field(
        default=None,
        max_length=POST_EXTERNAL_RESOURCES_MAX_COUNT,
    )
    height: int | None = Field(default=None, ge=80, le=4000)
    inherit_theme: bool | None = None

    model_config = ConfigDict(extra="forbid")

    @field_validator("external_styles", "external_scripts")
    @classmethod
    def validate_external_urls(
        cls,
        urls: list[str] | None,
    ) -> list[str] | None:
        if urls is None:
            return None
        return [validate_https_resource_url(item) for item in urls]


class AdminCodeComponentItem(BaseModel):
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

    model_config = ConfigDict(extra="forbid", from_attributes=True)


class AdminCodeComponentListResponse(BaseModel):
    items: list[AdminCodeComponentItem]

    model_config = ConfigDict(extra="forbid")


class PostRawDocument(PostCodePayload):
    @model_validator(mode="after")
    def validate_code_size(self) -> "PostRawDocument":
        total_length = len(self.html) + len(self.css) + len(self.js)
        if total_length > POST_RAW_DOC_MAX_CODE_LENGTH:
            raise ValueError(
                f"raw document code length must not exceed "
                f"{POST_RAW_DOC_MAX_CODE_LENGTH}",
            )
        return self


def validate_unique_embed_keys(embeds: Sequence[PostEmbedBlock]) -> None:
    seen: set[str] = set()
    for embed in embeds:
        if embed.key in seen:
            raise ValueError(f"duplicate embed key: {embed.key}")
        seen.add(embed.key)


def validate_post_content_consistency(
    *,
    content_mode: PostContentMode,
    content_md: str,
    raw_doc: PostRawDocument | None,
) -> None:
    if content_mode == "markdown":
        if not content_md.strip():
            raise ValueError("content_md must not be empty in markdown mode")
        return
    if raw_doc is None or not raw_doc.html.strip():
        raise ValueError("raw_doc.html must not be empty in html mode")
