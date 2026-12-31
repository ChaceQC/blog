from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

import pytest

from app.schemas.content import PostEmbedBlock, PostRawDocument
from app.services.content import (
    ContentService,
    ContentSlugExistsError,
    ContentValidationError,
    CreatePageCommand,
    CreatePostCommand,
    UpdatePageCommand,
    UpdatePostCommand,
)


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@dataclass
class FakePost:
    id: int
    title: str
    slug: str
    summary: str | None
    content_md: str
    content_html: str
    author_id: int
    status: str
    visibility: str
    cover_file_id: int | None
    word_count: int
    seo_title: str | None
    seo_description: str | None
    content_mode: str = "markdown"
    embeds_json: str | None = None
    raw_doc_json: str | None = None
    view_count: int = 0
    like_count: int = 0
    comment_count: int = 0
    seo_keywords: str | None = None
    category_names: list[str] = field(default_factory=list)
    tag_names: list[str] = field(default_factory=list)
    published_at: object | None = None
    created_at: object | None = None
    updated_at: object | None = None
    deleted_at: object | None = None


@dataclass
class FakePage:
    id: int
    title: str
    slug: str
    content_md: str
    content_html: str
    status: str
    show_in_nav: bool
    sort_order: int
    seo_title: str | None
    seo_description: str | None
    deleted_at: object | None = None


class FakeContentRepository:
    def __init__(self) -> None:
        self.posts: list[FakePost] = []
        self.pages: list[FakePage] = []
        self.file_ids: set[int] = set()
        self.file_usages: dict[tuple[str, int], list[tuple[int, str]]] = {}
        self.post_categories: dict[int, list[str]] = {}
        self.post_tags: dict[int, list[str]] = {}
        self.cleared_post_interaction_ids: list[int] = []
        self.commit_count = 0

    async def list_posts(self, *, limit: int, offset: int) -> list[FakePost]:
        posts = [post for post in self.posts if post.deleted_at is None]
        return posts[offset : offset + limit]

    async def list_public_posts(
        self,
        *,
        limit: int,
        offset: int,
        category_slug: str | None = None,
        tag_slug: str | None = None,
    ) -> list[FakePost]:
        assert category_slug is None
        assert tag_slug is None
        return [
            post
            for post in self.posts
            if post.status == "published" and post.visibility == "public"
        ][offset : offset + limit]

    async def get_post(self, post_id: int) -> FakePost | None:
        return next(
            (
                post
                for post in self.posts
                if post.id == post_id and post.deleted_at is None
            ),
            None,
        )

    async def get_post_by_slug(self, slug: str) -> FakePost | None:
        return next(
            (
                post
                for post in self.posts
                if post.slug == slug and post.deleted_at is None
            ),
            None,
        )

    async def get_public_post_by_slug(self, slug: str) -> FakePost | None:
        return next(
            (
                post
                for post in self.posts
                if post.slug == slug
                and post.status == "published"
                and post.visibility == "public"
            ),
            None,
        )

    async def create_post(self, **payload: object) -> FakePost:
        post = FakePost(id=len(self.posts) + 1, **payload)
        self.posts.append(post)
        return post

    async def file_exists(self, file_id: int) -> bool:
        return file_id in self.file_ids

    async def replace_file_usages(
        self,
        *,
        entity_type: str,
        entity_id: int,
        usages: list[tuple[int, str]],
    ) -> None:
        self.file_usages[(entity_type, entity_id)] = list(usages)

    async def clear_post_interactions(self, *, post_id: int) -> None:
        self.cleared_post_interaction_ids.append(post_id)
        for post in self.posts:
            if post.id != post_id:
                continue
            post.view_count = 0
            post.like_count = 0
            post.comment_count = 0
            break

    async def replace_post_categories(
        self,
        *,
        post_id: int,
        category_names: list[str],
    ) -> None:
        self.post_categories[post_id] = list(category_names)
        post = await self.get_post(post_id)
        if post is not None:
            post.category_names = list(category_names)

    async def replace_post_tags(
        self,
        *,
        post_id: int,
        tag_names: list[str],
    ) -> None:
        self.post_tags[post_id] = list(tag_names)
        post = await self.get_post(post_id)
        if post is not None:
            post.tag_names = list(tag_names)

    async def list_pages(self, *, limit: int, offset: int) -> list[FakePage]:
        pages = [page for page in self.pages if page.deleted_at is None]
        return pages[offset : offset + limit]

    async def get_page(self, page_id: int) -> FakePage | None:
        return next(
            (
                page
                for page in self.pages
                if page.id == page_id and page.deleted_at is None
            ),
            None,
        )

    async def get_page_by_slug(self, slug: str) -> FakePage | None:
        return next(
            (
                page
                for page in self.pages
                if page.slug == slug and page.deleted_at is None
            ),
            None,
        )

    async def create_page(self, **payload: object) -> FakePage:
        page = FakePage(id=len(self.pages) + 1, **payload)
        self.pages.append(page)
        return page

    async def commit(self) -> None:
        self.commit_count += 1

    async def refresh(self, instance: object) -> None:
        return None


@pytest.mark.anyio
async def test_create_post_renders_safe_html_and_counts_words() -> None:
    repository = FakeContentRepository()
    service = ContentService(repository=repository)

    post = await service.create_post(
        CreatePostCommand(
            title="第一篇文章",
            slug="first-post",
            summary="摘要",
            content_md="hello <script>\n\nworld",
            author_id=1,
            status="draft",
            visibility="public",
            cover_file_id=None,
            seo_title=None,
            seo_description=None,
        ),
    )

    assert post.content_html == "<p>hello &lt;script&gt;</p>\n<p>world</p>"
    assert post.word_count == 3
    assert repository.commit_count == 1


@pytest.mark.anyio
async def test_create_post_rejects_duplicate_slug() -> None:
    repository = FakeContentRepository()
    service = ContentService(repository=repository)
    command = CreatePostCommand(
        title="第一篇文章",
        slug="first-post",
        summary=None,
        content_md="正文",
        author_id=1,
        status="draft",
        visibility="public",
        cover_file_id=None,
        seo_title=None,
        seo_description=None,
    )
    await service.create_post(command)

    with pytest.raises(ContentSlugExistsError):
        await service.create_post(command)


@pytest.mark.anyio
async def test_update_page_rerenders_content() -> None:
    repository = FakeContentRepository()
    service = ContentService(repository=repository)
    page = await service.create_page(
        CreatePageCommand(
            title="关于",
            slug="about",
            content_md="旧内容",
            status="draft",
            show_in_nav=True,
            sort_order=0,
            seo_title=None,
            seo_description=None,
        ),
    )

    updated = await service.update_page(
        page_id=page.id,
        command=UpdatePageCommand(content_md="新内容 <b>"),
    )

    assert updated.content_html == "<p>新内容 &lt;b&gt;</p>"
    assert repository.commit_count == 2


@pytest.mark.anyio
async def test_list_public_posts_only_returns_published_public_posts() -> None:
    repository = FakeContentRepository()
    service = ContentService(repository=repository)
    await service.create_post(
        CreatePostCommand(
            title="公开文章",
            slug="public-post",
            summary=None,
            content_md="正文",
            author_id=1,
            status="published",
            visibility="public",
            cover_file_id=None,
            seo_title=None,
            seo_description=None,
        ),
    )
    await service.create_post(
        CreatePostCommand(
            title="隐藏文章",
            slug="hidden-post",
            summary=None,
            content_md="正文",
            author_id=1,
            status="published",
            visibility="hidden",
            cover_file_id=None,
            seo_title=None,
            seo_description=None,
        ),
    )

    posts = await service.list_public_posts(limit=10, offset=0)
    post = await service.get_public_post_by_slug("public-post")

    assert [item.slug for item in posts] == ["public-post"]
    assert post.title == "公开文章"


@pytest.mark.anyio
async def test_create_post_records_cover_and_body_file_usages() -> None:
    repository = FakeContentRepository()
    repository.file_ids.update({3, 5})
    service = ContentService(repository=repository)

    post = await service.create_post(
        CreatePostCommand(
            title="带图文章",
            slug="image-post",
            summary=None,
            content_md="![配图](/api/public/posts/image-post/files/5/render)",
            author_id=1,
            status="draft",
            visibility="public",
            cover_file_id=3,
            seo_title=None,
            seo_description=None,
        ),
    )

    assert repository.file_usages[("post", post.id)] == [
        (3, "cover"),
        (5, "post_body"),
    ]


@pytest.mark.anyio
async def test_create_post_records_taxonomy_and_scheduled_time() -> None:
    repository = FakeContentRepository()
    service = ContentService(repository=repository)
    scheduled_at = datetime.now(UTC) + timedelta(days=1)

    post = await service.create_post(
        CreatePostCommand(
            title="定时文章",
            slug="scheduled-post",
            summary=None,
            content_md="正文",
            author_id=1,
            status="scheduled",
            visibility="public",
            cover_file_id=None,
            seo_title="SEO 标题",
            seo_description="SEO 描述",
            seo_keywords="博客,定时",
            category_names=["技术", "技术", " 随笔 "],
            tag_names=["FastAPI", "React"],
            published_at=scheduled_at,
        ),
    )

    assert post.published_at == scheduled_at
    assert post.seo_keywords == "博客,定时"
    assert post.category_names == ["技术", "随笔"]
    assert post.tag_names == ["FastAPI", "React"]
    assert repository.post_categories[post.id] == ["技术", "随笔"]
    assert repository.post_tags[post.id] == ["FastAPI", "React"]


@pytest.mark.anyio
async def test_update_post_replaces_file_usages() -> None:
    repository = FakeContentRepository()
    repository.file_ids.update({1, 2, 8})
    service = ContentService(repository=repository)
    post = await service.create_post(
        CreatePostCommand(
            title="旧文章",
            slug="old-post",
            summary=None,
            content_md="![旧图](/api/public/posts/old-post/files/1/render)",
            author_id=1,
            status="draft",
            visibility="public",
            cover_file_id=2,
            seo_title=None,
            seo_description=None,
        ),
    )

    await service.update_post(
        post_id=post.id,
        command=UpdatePostCommand(
            cover_file_id=None,
            content_md="![新图](/api/public/posts/old-post/files/8/render)",
        ),
    )

    assert repository.file_usages[("post", post.id)] == [(8, "post_body")]


@pytest.mark.anyio
async def test_delete_post_soft_deletes_and_releases_slug() -> None:
    repository = FakeContentRepository()
    repository.file_ids.update({1, 2})
    service = ContentService(repository=repository)
    post = await service.create_post(
        CreatePostCommand(
            title="待删文章",
            slug="old-post",
            summary=None,
            content_md="![旧图](/api/public/posts/old-post/files/1/render)",
            author_id=1,
            status="draft",
            visibility="public",
            cover_file_id=2,
            seo_title=None,
            seo_description=None,
        ),
    )
    post.view_count = 12
    post.like_count = 4
    post.comment_count = 3

    deleted = await service.delete_post(post.id)
    recreated = await service.create_post(
        CreatePostCommand(
            title="新文章",
            slug="old-post",
            summary=None,
            content_md="正文",
            author_id=1,
            status="draft",
            visibility="public",
            cover_file_id=None,
            seo_title=None,
            seo_description=None,
        ),
    )

    assert deleted.deleted_at is not None
    assert deleted.slug == f"old-post-deleted-{post.id}"
    assert deleted.view_count == 0
    assert deleted.like_count == 0
    assert deleted.comment_count == 0
    assert repository.file_usages[("post", post.id)] == []
    assert repository.cleared_post_interaction_ids == [post.id]
    assert recreated.id != post.id
    assert recreated.slug == "old-post"


@pytest.mark.anyio
async def test_delete_page_soft_deletes_and_releases_slug() -> None:
    repository = FakeContentRepository()
    service = ContentService(repository=repository)
    page = await service.create_page(
        CreatePageCommand(
            title="关于",
            slug="about",
            content_md="旧内容",
            status="published",
            show_in_nav=True,
            sort_order=0,
            seo_title=None,
            seo_description=None,
        ),
    )

    deleted = await service.delete_page(page.id)
    recreated = await service.create_page(
        CreatePageCommand(
            title="新的关于",
            slug="about",
            content_md="新内容",
            status="draft",
            show_in_nav=False,
            sort_order=0,
            seo_title=None,
            seo_description=None,
        ),
    )

    assert deleted.deleted_at is not None
    assert deleted.slug == f"about-deleted-{page.id}"
    assert recreated.id != page.id
    assert recreated.slug == "about"


@pytest.mark.anyio
async def test_create_markdown_post_with_embeds_persists_and_tracks_file_usages() -> (
    None
):
    repository = FakeContentRepository()
    repository.file_ids.update({4, 6})
    service = ContentService(repository=repository)

    post = await service.create_post(
        CreatePostCommand(
            title="带代码组件的文章",
            slug="embed-post",
            summary=None,
            content_md="正文\n\n::embed[hero]",
            content_mode="markdown",
            embeds=[
                PostEmbedBlock(
                    key="hero",
                    title="交互卡片",
                    html='<img src="/api/public/posts/embed-post/files/4/render">',
                    css=(
                        ".card{background:url("
                        "/api/public/posts/embed-post/files/6/render)}"
                    ),
                    js="console.log('ok')",
                    chrome="bare",
                    height=320,
                ),
            ],
            author_id=1,
            status="published",
            visibility="public",
            cover_file_id=None,
            seo_title=None,
            seo_description=None,
        ),
    )

    assert '<div class="post-embed-slot" data-embed-key="hero"></div>' in (
        post.content_html
    )
    assert repository.file_usages[("post", post.id)] == [
        (4, "post_body"),
        (6, "post_body"),
    ]
    admin_read = await service.get_admin_post(post.id)
    public_read = await service.get_public_post_by_slug("embed-post")
    assert admin_read.content_mode == "markdown"
    assert len(admin_read.embeds) == 1
    assert admin_read.embeds[0].key == "hero"
    assert admin_read.embeds[0].chrome == "bare"
    assert admin_read.raw_doc is None
    assert public_read.embeds[0].height == 320


@pytest.mark.anyio
async def test_create_html_post_leaves_content_html_empty_and_counts_html_words() -> (
    None
):
    repository = FakeContentRepository()
    repository.file_ids.add(9)
    service = ContentService(repository=repository)

    post = await service.create_post(
        CreatePostCommand(
            title="整篇原生文章",
            slug="raw-html-post",
            summary="原生摘要",
            content_md="",
            content_mode="html",
            raw_doc=PostRawDocument(
                html=(
                    "<style>.hero{color:red}</style>"
                    "<script>const x = 'ignored';</script>"
                    "<main><h1>原生展示</h1>"
                    '<img src="/api/public/posts/raw-html-post/files/9/render">'
                    "<p>Hello world</p></main>"
                ),
                css=".hero{padding:12px}",
            ),
            author_id=1,
            status="published",
            visibility="public",
            cover_file_id=None,
            seo_title=None,
            seo_description=None,
        ),
    )

    assert post.content_mode == "html"
    assert post.content_html == ""
    assert post.word_count == 6
    assert repository.file_usages[("post", post.id)] == [(9, "post_body")]

    list_items = await service.list_public_posts(limit=10, offset=0)
    assert list_items[0].word_count == 6
    assert not hasattr(list_items[0], "raw_doc")

    detail = await service.get_public_post_by_slug("raw-html-post")
    assert detail.content_mode == "html"
    assert detail.content_html == ""
    assert detail.raw_doc is not None
    assert "<h1>原生展示</h1>" in detail.raw_doc.html


@pytest.mark.anyio
async def test_update_post_switches_content_mode_and_validates_merged_state() -> None:
    repository = FakeContentRepository()
    repository.file_ids.update({10, 11})
    service = ContentService(repository=repository)

    post = await service.create_post(
        CreatePostCommand(
            title="模式切换文章",
            slug="switch-post",
            summary=None,
            content_md="初始正文",
            author_id=1,
            status="draft",
            visibility="public",
            cover_file_id=None,
            seo_title=None,
            seo_description=None,
        ),
    )

    with pytest.raises(ContentValidationError):
        await service.update_post(
            post_id=post.id,
            command=UpdatePostCommand(content_mode="html"),
        )

    switched = await service.update_post(
        post_id=post.id,
        command=UpdatePostCommand(
            content_mode="html",
            content_md="",
            raw_doc=PostRawDocument(
                html=(
                    "<section><h1>原生模式</h1>"
                    '<img src="/api/public/posts/switch-post/files/10/render">'
                    "</section>"
                ),
            ),
        ),
    )
    assert switched.content_mode == "html"
    assert switched.content_html == ""
    assert switched.word_count == 4
    assert repository.file_usages[("post", post.id)] == [(10, "post_body")]

    with pytest.raises(ContentValidationError):
        await service.update_post(
            post_id=post.id,
            command=UpdatePostCommand(raw_doc=None),
        )

    with pytest.raises(ContentValidationError):
        await service.update_post(
            post_id=post.id,
            command=UpdatePostCommand(content_mode="markdown"),
        )

    reverted = await service.update_post(
        post_id=post.id,
        command=UpdatePostCommand(
            content_mode="markdown",
            content_md="回到正文 ![图](/api/public/posts/switch-post/files/11/render)",
            raw_doc=None,
        ),
    )
    assert reverted.content_mode == "markdown"
    assert "<p>回到正文" in reverted.content_html
    assert reverted.raw_doc_json is None
    assert repository.file_usages[("post", post.id)] == [(11, "post_body")]


@pytest.mark.anyio
async def test_legacy_post_without_code_embed_fields_reads_defaults() -> None:
    repository = FakeContentRepository()
    legacy = FakePost(
        id=99,
        title="历史文章",
        slug="legacy-post",
        summary=None,
        content_md="旧内容",
        content_html="<p>旧内容</p>",
        author_id=1,
        status="published",
        visibility="public",
        cover_file_id=None,
        word_count=3,
        seo_title=None,
        seo_description=None,
        content_mode="",
        embeds_json=None,
        raw_doc_json=None,
    )
    repository.posts.append(legacy)
    service = ContentService(repository=repository)

    admin_item = await service.get_admin_post(99)
    public_item = await service.get_public_post_by_slug("legacy-post")

    assert admin_item.content_mode == "markdown"
    assert admin_item.embeds == []
    assert admin_item.raw_doc is None
    assert public_item.content_mode == "markdown"
    assert public_item.embeds == []
    assert public_item.raw_doc is None
