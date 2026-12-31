from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import commit_session
from app.models.content import CodeComponent, Post


class CodeComponentRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_components(
        self,
        *,
        limit: int,
        offset: int,
    ) -> Sequence[CodeComponent]:
        result = await self.session.execute(
            select(CodeComponent)
            .where(CodeComponent.deleted_at.is_(None))
            .order_by(CodeComponent.updated_at.desc(), CodeComponent.id.desc())
            .limit(limit)
            .offset(offset),
        )
        return list(result.scalars().all())

    async def get_component(self, component_id: int) -> CodeComponent | None:
        result = await self.session.execute(
            select(CodeComponent).where(
                CodeComponent.id == component_id,
                CodeComponent.deleted_at.is_(None),
            ),
        )
        return result.scalar_one_or_none()

    async def get_component_by_key(self, key: str) -> CodeComponent | None:
        result = await self.session.execute(
            select(CodeComponent).where(
                CodeComponent.key == key,
                CodeComponent.deleted_at.is_(None),
            ),
        )
        return result.scalar_one_or_none()

    async def get_components_by_keys(
        self,
        keys: Sequence[str],
    ) -> list[CodeComponent]:
        unique_keys = list(dict.fromkeys(keys))
        if not unique_keys:
            return []
        result = await self.session.execute(
            select(CodeComponent).where(
                CodeComponent.key.in_(unique_keys),
                CodeComponent.deleted_at.is_(None),
            ),
        )
        return list(result.scalars().all())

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
    ) -> CodeComponent:
        component = CodeComponent(
            key=key,
            title=title,
            description=description,
            category=category,
            chrome=chrome,
            payload_json=payload_json,
            author_id=author_id,
        )
        self.session.add(component)
        await self.session.flush()
        return component

    async def list_markdown_posts_for_embed_usage(
        self,
    ) -> Sequence[tuple[str, str | None]]:
        result = await self.session.execute(
            select(Post.content_html, Post.embeds_json).where(
                Post.deleted_at.is_(None),
                Post.content_mode == "markdown",
            ),
        )
        return [
            (str(row.content_html or ""), row.embeds_json)
            for row in result.all()
        ]

    async def commit(self) -> None:
        await commit_session(self.session)

    async def refresh(self, instance: object) -> None:
        await self.session.refresh(instance)
