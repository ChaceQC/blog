from collections.abc import Sequence
from typing import Protocol

from app.core.auth import utc_now
from app.models.content import CodeComponent
from app.schemas.content_embeds import PostEmbedBlock
from app.services.code_component_helpers import (
    CODE_COMPONENT_KEY_MAX_LENGTH,
    AdminCodeComponentRead,
    CreateCodeComponentCommand,
    UpdateCodeComponentCommand,
    deleted_component_key,
    deserialize_code_payload,
    extract_local_embed_keys,
    merge_and_validate_payload,
    normalize_optional_text,
    reject_null_required_fields,
    require_non_empty_title,
    serialize_code_payload,
    to_admin_read,
    to_post_embed_block,
    validate_code_payload,
)
from app.services.content_embeds import extract_embed_slot_keys
from app.services.update_commands import is_set


class CodeComponentNotFoundError(Exception):
    pass


class CodeComponentKeyExistsError(Exception):
    pass


class CodeComponentRepositoryProtocol(Protocol):
    async def list_components(
        self,
        *,
        limit: int,
        offset: int,
    ) -> Sequence[CodeComponent]: ...

    async def get_component(self, component_id: int) -> CodeComponent | None: ...

    async def get_component_by_key(self, key: str) -> CodeComponent | None: ...

    async def get_components_by_keys(
        self,
        keys: Sequence[str],
    ) -> list[CodeComponent]: ...

    async def create_component(
        self,
        *,
        key: str,
        title: str,
        description: str | None,
        category: str | None,
        chrome: str,
        payload_json: str,
        author_id: int,
    ) -> CodeComponent: ...

    async def list_markdown_posts_for_embed_usage(
        self,
    ) -> Sequence[tuple[str, str | None]]: ...

    async def commit(self) -> None: ...

    async def refresh(self, instance: object) -> None: ...


class CodeComponentService:
    def __init__(self, *, repository: CodeComponentRepositoryProtocol) -> None:
        self.repository = repository

    async def list_admin_components(
        self,
        *,
        limit: int,
        offset: int,
    ) -> list[AdminCodeComponentRead]:
        components = await self.repository.list_components(limit=limit, offset=offset)
        if not components:
            return []
        usage_counts = await self._compute_usage_counts()
        return [
            to_admin_read(component, usage_count=usage_counts.get(component.key, 0))
            for component in components
        ]

    async def get_admin_component(
        self,
        component_id: int,
    ) -> AdminCodeComponentRead:
        component = await self._get_or_raise(component_id)
        usage_counts = await self._compute_usage_counts()
        return to_admin_read(
            component,
            usage_count=usage_counts.get(component.key, 0),
        )

    async def create_component(
        self,
        command: CreateCodeComponentCommand,
    ) -> AdminCodeComponentRead:
        await self._ensure_key_available(command.key)
        title = require_non_empty_title(command.title)
        payload = validate_code_payload(
            html=command.html,
            css=command.css,
            js=command.js,
            js_module=command.js_module,
            external_styles=list(command.external_styles),
            external_scripts=list(command.external_scripts),
            height=command.height,
            inherit_theme=command.inherit_theme,
        )
        component = await self.repository.create_component(
            key=command.key,
            title=title,
            description=normalize_optional_text(command.description),
            category=normalize_optional_text(command.category),
            chrome=command.chrome,
            payload_json=serialize_code_payload(payload),
            author_id=command.author_id,
        )
        await self.repository.commit()
        await self.repository.refresh(component)
        usage_counts = await self._compute_usage_counts()
        return to_admin_read(
            component,
            usage_count=usage_counts.get(component.key, 0),
        )

    async def update_component(
        self,
        *,
        component_id: int,
        command: UpdateCodeComponentCommand,
    ) -> AdminCodeComponentRead:
        component = await self._get_or_raise(component_id)
        reject_null_required_fields(command)

        if is_set(command.key):
            assert command.key is not None
            await self._ensure_key_available(command.key, current_id=component.id)
            component.key = command.key
        if is_set(command.title):
            assert command.title is not None
            component.title = require_non_empty_title(command.title)
        if is_set(command.description):
            component.description = normalize_optional_text(command.description)
        if is_set(command.category):
            component.category = normalize_optional_text(command.category)
        if is_set(command.chrome):
            assert command.chrome is not None
            component.chrome = command.chrome

        current_payload = deserialize_code_payload(component.payload_json)
        merged_payload = merge_and_validate_payload(current_payload, command)
        component.payload_json = serialize_code_payload(merged_payload)

        await self.repository.commit()
        await self.repository.refresh(component)
        usage_counts = await self._compute_usage_counts()
        return to_admin_read(
            component,
            usage_count=usage_counts.get(component.key, 0),
        )

    async def delete_component(
        self,
        component_id: int,
    ) -> AdminCodeComponentRead:
        component = await self._get_or_raise(component_id)
        original_key = component.key
        component.deleted_at = utc_now()
        component.key = deleted_component_key(original_key, component.id)
        await self.repository.commit()
        await self.repository.refresh(component)
        return to_admin_read(component, usage_count=0, key_override=original_key)

    async def resolve_embeds_for_markdown(
        self,
        content_html: str,
        local_embeds: Sequence[PostEmbedBlock],
    ) -> list[PostEmbedBlock]:
        resolved = list(local_embeds)
        slot_keys = extract_embed_slot_keys(content_html)
        if not slot_keys:
            return resolved
        local_keys = {embed.key for embed in resolved}
        missing_keys = [key for key in slot_keys if key not in local_keys]
        if not missing_keys:
            return resolved

        shared_components = await self.repository.get_components_by_keys(missing_keys)
        components_by_key = {item.key: item for item in shared_components}
        for key in missing_keys:
            component = components_by_key.get(key)
            if component is not None:
                resolved.append(to_post_embed_block(component))
        return resolved

    async def _get_or_raise(self, component_id: int) -> CodeComponent:
        component = await self.repository.get_component(component_id)
        if component is None:
            raise CodeComponentNotFoundError("code component not found")
        return component

    async def _ensure_key_available(
        self,
        key: str,
        *,
        current_id: int | None = None,
    ) -> None:
        existing = await self.repository.get_component_by_key(key)
        if existing is not None and existing.id != current_id:
            raise CodeComponentKeyExistsError("code component key already exists")

    async def _compute_usage_counts(self) -> dict[str, int]:
        rows = await self.repository.list_markdown_posts_for_embed_usage()
        counts: dict[str, int] = {}
        for content_html, embeds_json in rows:
            slot_keys = set(extract_embed_slot_keys(content_html))
            if not slot_keys:
                continue
            local_keys = extract_local_embed_keys(embeds_json)
            for key in slot_keys - local_keys:
                counts[key] = counts.get(key, 0) + 1
        return counts


__all__ = [
    "CODE_COMPONENT_KEY_MAX_LENGTH",
    "AdminCodeComponentRead",
    "CodeComponentKeyExistsError",
    "CodeComponentNotFoundError",
    "CodeComponentRepositoryProtocol",
    "CodeComponentService",
    "CreateCodeComponentCommand",
    "UpdateCodeComponentCommand",
    "deleted_component_key",
]
