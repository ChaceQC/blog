from tests.admin_files_api_helpers import (
    UTC,
    FakeDownloadFileService,
    FakeLogService,
    FakePublicFileContentService,
    TestClient,
    _assert_signed_cache_headers,
    _png_bytes,
    app,
    create_article_render_token,
    datetime,
    get_content_service,
    get_file_service,
    get_log_service,
    get_settings,
)


def test_post_file_render_uses_article_image_endpoint(tmp_path) -> None:
    file_path = tmp_path / "cover.png"
    file_path.write_bytes(_png_bytes())
    logs = FakeLogService()
    app.dependency_overrides[get_file_service] = (
        lambda: FakeDownloadFileService(file_path)
    )
    app.dependency_overrides[get_content_service] = (
        lambda: FakePublicFileContentService()
    )
    app.dependency_overrides[get_log_service] = lambda: logs
    client = TestClient(app)
    settings = get_settings()
    access = create_article_render_token(
        post_slug="public-post",
        file_id=1,
        expires_seconds=settings.file_temporary_url_expire_seconds,
        secret_key=settings.file_token_signing_key,
    )

    try:
        response = client.get(
            "/api/public/posts/public-post/files/1/render",
            params={"expires": access.expires, "token": access.token},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert response.content == _png_bytes()
    _assert_signed_cache_headers(response)
    assert logs.items[0]["access_type"] == "post_image_render"
    assert logs.items[0]["path"] == "/api/public/posts/public-post/files/1/render"

def test_post_file_thumbnail_uses_article_image_endpoint(tmp_path) -> None:
    file_path = tmp_path / "cover.jpg"
    file_path.write_bytes(_png_bytes())
    logs = FakeLogService()
    app.dependency_overrides[get_file_service] = (
        lambda: FakeDownloadFileService(file_path)
    )
    app.dependency_overrides[get_content_service] = (
        lambda: FakePublicFileContentService()
    )
    app.dependency_overrides[get_log_service] = lambda: logs
    client = TestClient(app)
    settings = get_settings()
    access = create_article_render_token(
        post_slug="public-post",
        file_id=1,
        expires_seconds=settings.file_temporary_url_expire_seconds,
        secret_key=settings.file_token_signing_key,
    )

    try:
        response = client.get(
            "/api/public/posts/public-post/files/1/thumbnail",
            params={"expires": access.expires, "token": access.token},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.headers["content-type"] == "image/jpeg"
    assert response.content == _png_bytes()
    _assert_signed_cache_headers(response)
    assert logs.items[0]["access_type"] == "post_image_thumbnail"
    assert logs.items[0]["path"] == "/api/public/posts/public-post/files/1/thumbnail"

def test_article_render_token_is_stable_inside_cache_window(monkeypatch) -> None:
    settings = get_settings()
    first_now = datetime.fromtimestamp(1_800_000_010, UTC)
    monkeypatch.setattr(
        "app.services.file_tokens.utc_now",
        lambda: first_now,
    )
    first = create_article_render_token(
        post_slug="public-post",
        file_id=1,
        expires_seconds=settings.file_temporary_url_expire_seconds,
        secret_key=settings.file_token_signing_key,
    )

    monkeypatch.setattr(
        "app.services.file_tokens.utc_now",
        lambda: datetime.fromtimestamp(1_800_000_040, UTC),
    )
    second = create_article_render_token(
        post_slug="public-post",
        file_id=1,
        expires_seconds=settings.file_temporary_url_expire_seconds,
        secret_key=settings.file_token_signing_key,
    )

    monkeypatch.setattr(
        "app.services.file_tokens.utc_now",
        lambda: datetime.fromtimestamp(1_800_000_170, UTC),
    )
    third = create_article_render_token(
        post_slug="public-post",
        file_id=1,
        expires_seconds=settings.file_temporary_url_expire_seconds,
        secret_key=settings.file_token_signing_key,
    )

    assert second == first
    assert third.expires > first.expires
    assert third.token != first.token

def test_post_file_render_rejects_missing_image_token(tmp_path) -> None:
    file_path = tmp_path / "cover.png"
    file_path.write_bytes(_png_bytes())
    logs = FakeLogService()
    app.dependency_overrides[get_file_service] = (
        lambda: FakeDownloadFileService(file_path)
    )
    app.dependency_overrides[get_content_service] = (
        lambda: FakePublicFileContentService()
    )
    app.dependency_overrides[get_log_service] = lambda: logs
    client = TestClient(app)

    try:
        response = client.get("/api/public/posts/public-post/files/1/render")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 403
    assert response.json()["detail"] == "invalid image access"
    assert logs.items[0]["access_type"] == "post_image_render"
    assert logs.items[0]["status_code"] == 403


def test_post_file_render_allows_image_referenced_in_embeds_and_raw_doc(
    tmp_path,
) -> None:
    from app.schemas.content import PostEmbedBlock, PostRawDocument
    from app.services.content_read_models import PublicPostDetailRead
    from app.services.file_downloads import prepare_article_render
    from app.services.file_storage import article_render_reference_exists

    public_dir = tmp_path / "public" / "2026" / "12"
    public_dir.mkdir(parents=True)
    image_path = public_dir / "diagram.png"
    image_path.write_bytes(_png_bytes())

    class FakeFileRepo:
        async def get_file(self, file_id: int):
            if file_id not in {7, 8, 9}:
                return None
            return type(
                "FileObj",
                (),
                {
                    "id": file_id,
                    "status": "active",
                    "visibility": "public",
                    "mime_type": "image/png",
                    "object_key": "public/2026/12/diagram.png",
                    "original_name": "diagram.png",
                    "sha256": "a" * 64,
                },
            )()

    class RealRefFileService:
        async def prepare_article_render(
            self,
            *,
            file_id: int,
            post_slug: str,
            post_cover_file_id: int | None,
            post_content_md: str,
            post_content_html: str,
            post_extra_contents=(),
            upload_root,
        ):
            return await prepare_article_render(
                FakeFileRepo(),
                file_id=file_id,
                post_slug=post_slug,
                post_cover_file_id=post_cover_file_id,
                post_content_md=post_content_md,
                post_content_html=post_content_html,
                post_extra_contents=post_extra_contents,
                upload_root=tmp_path,
            )

    class EmbedAndRawContentService:
        async def get_public_post_by_slug(self, slug: str) -> PublicPostDetailRead:
            if slug == "embed-post":
                return PublicPostDetailRead(
                    id=2,
                    title="组件文章",
                    slug=slug,
                    summary=None,
                    cover_file_id=None,
                    word_count=10,
                    view_count=0,
                    like_count=0,
                    comment_count=0,
                    seo_title=None,
                    seo_description=None,
                    seo_keywords=None,
                    category_names=[],
                    tag_names=[],
                    published_at=datetime(2026, 12, 31, tzinfo=UTC),
                    updated_at=datetime(2026, 12, 31, tzinfo=UTC),
                    content_md="::embed[hero]",
                    content_html=(
                        '<div class="post-embed-slot" data-embed-key="hero"></div>'
                    ),
                    content_mode="markdown",
                    embeds=[
                        PostEmbedBlock(
                            key="hero",
                            title="演示",
                            css=(
                                ".box{background:url("
                                "/api/public/posts/embed-post/files/7/render)}"
                            ),
                        ),
                    ],
                    raw_doc=None,
                )
            return PublicPostDetailRead(
                id=3,
                title="原生文章",
                slug=slug,
                summary=None,
                cover_file_id=None,
                word_count=5,
                view_count=0,
                like_count=0,
                comment_count=0,
                seo_title=None,
                seo_description=None,
                seo_keywords=None,
                category_names=[],
                tag_names=[],
                published_at=datetime(2026, 12, 31, tzinfo=UTC),
                updated_at=datetime(2026, 12, 31, tzinfo=UTC),
                content_md="",
                content_html="",
                content_mode="html",
                embeds=[],
                raw_doc=PostRawDocument(
                    html=(
                        '<img src="/api/public/posts/raw-post/files/8/render" '
                        'alt="diagram">'
                    ),
                ),
            )

    assert article_render_reference_exists(
        post_slug="raw-post",
        file_id=8,
        cover_file_id=None,
        content_md="",
        content_html="",
        extra_contents=['<img src="/api/public/posts/raw-post/files/8/render">'],
    )

    logs = FakeLogService()
    app.dependency_overrides[get_file_service] = lambda: RealRefFileService()
    app.dependency_overrides[get_content_service] = (
        lambda: EmbedAndRawContentService()
    )
    app.dependency_overrides[get_log_service] = lambda: logs
    client = TestClient(app)
    settings = get_settings()

    embed_token = create_article_render_token(
        post_slug="embed-post",
        file_id=7,
        expires_seconds=settings.file_temporary_url_expire_seconds,
        secret_key=settings.file_token_signing_key,
    )
    raw_token = create_article_render_token(
        post_slug="raw-post",
        file_id=8,
        expires_seconds=settings.file_temporary_url_expire_seconds,
        secret_key=settings.file_token_signing_key,
    )
    unreferenced_token = create_article_render_token(
        post_slug="raw-post",
        file_id=9,
        expires_seconds=settings.file_temporary_url_expire_seconds,
        secret_key=settings.file_token_signing_key,
    )

    try:
        embed_resp = client.get(
            "/api/public/posts/embed-post/files/7/render",
            params={"expires": embed_token.expires, "token": embed_token.token},
        )
        raw_resp = client.get(
            "/api/public/posts/raw-post/files/8/render",
            params={"expires": raw_token.expires, "token": raw_token.token},
        )
        denied_resp = client.get(
            "/api/public/posts/raw-post/files/9/render",
            params={
                "expires": unreferenced_token.expires,
                "token": unreferenced_token.token,
            },
        )
    finally:
        app.dependency_overrides.clear()

    assert embed_resp.status_code == 200
    assert raw_resp.status_code == 200
    assert denied_resp.status_code == 403
    assert denied_resp.json()["detail"] == "file is not referenced by post"
