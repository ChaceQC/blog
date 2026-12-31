from datetime import UTC, datetime
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.api.admin.dependencies import get_current_admin_user
from app.api.dependencies import (
    get_content_service,
    get_encryption_session_manager,
    get_log_service,
)
from app.core.encryption import EncryptionProfile
from app.main import app
from app.schemas.encryption import EncryptedApiRequest, EncryptedApiResponse
from app.services.auth import AuthenticatedUser
from app.services.content import (
    ContentValidationError,
    CreatePostCommand,
    UpdatePostCommand,
)
from tests.encryption_manager_helpers import PreparedResponseManagerMixin


class FakeContentService:
    async def list_admin_posts(self, *, limit: int, offset: int) -> list[object]:
        return await self.list_posts(limit=limit, offset=offset)

    async def list_posts(self, *, limit: int, offset: int) -> list[object]:
        assert limit == 1
        assert offset == 0
        return [
            SimpleNamespace(
                id=1,
                title="第一篇文章",
                slug="first-post",
                summary="摘要",
                content_md="正文",
                content_html="<p>正文</p>",
                content_mode="markdown",
                embeds=[],
                raw_doc=None,
                status="draft",
                visibility="public",
                cover_file_id=None,
                author_id=1,
                word_count=1,
                seo_title=None,
                seo_description=None,
                seo_keywords=None,
                category_names=[],
                tag_names=[],
                published_at=None,
                created_at=datetime(2026, 6, 16, tzinfo=UTC),
                updated_at=datetime(2026, 6, 16, tzinfo=UTC),
            ),
        ]

    async def create_post(self, command: CreatePostCommand) -> object:
        return SimpleNamespace(
            id=2,
            title=command.title,
            slug=command.slug,
            summary=command.summary,
            content_md=command.content_md,
            content_html="" if command.content_mode == "html" else "<p>正文</p>",
            content_mode=command.content_mode,
            embeds=list(command.embeds),
            raw_doc=command.raw_doc,
            status=command.status,
            visibility=command.visibility,
            cover_file_id=command.cover_file_id,
            author_id=command.author_id,
            word_count=1,
            seo_title=command.seo_title,
            seo_description=command.seo_description,
            seo_keywords=command.seo_keywords,
            category_names=list(command.category_names),
            tag_names=list(command.tag_names),
            published_at=None,
            created_at=datetime(2026, 6, 16, tzinfo=UTC),
            updated_at=datetime(2026, 6, 16, tzinfo=UTC),
        )

    async def update_post(
        self,
        *,
        post_id: int,
        command: UpdatePostCommand,
    ) -> object:
        raise ContentValidationError("raw_doc.html must not be empty in html mode")

    async def delete_post(self, post_id: int) -> object:
        assert post_id == 1
        return SimpleNamespace(
            id=1,
            title="第一篇文章",
            slug="first-post",
            summary="摘要",
            content_md="正文",
            content_html="<p>正文</p>",
            content_mode="markdown",
            embeds=[],
            raw_doc=None,
            status="draft",
            visibility="public",
            cover_file_id=None,
            author_id=1,
            word_count=1,
            seo_title=None,
            seo_description=None,
            seo_keywords=None,
            category_names=[],
            tag_names=[],
            published_at=None,
            created_at=datetime(2026, 6, 16, tzinfo=UTC),
            updated_at=datetime(2026, 6, 16, tzinfo=UTC),
        )

    async def delete_page(self, page_id: int) -> object:
        assert page_id == 1
        return SimpleNamespace(
            id=1,
            title="关于",
            slug="about",
            content_md="关于正文",
            content_html="<p>关于正文</p>",
            status="published",
            show_in_nav=True,
            sort_order=0,
            seo_title=None,
            seo_description=None,
            created_at=datetime(2026, 6, 16, tzinfo=UTC),
            updated_at=datetime(2026, 6, 16, tzinfo=UTC),
        )

    def admin_post_response(self, post: object) -> object:
        return post

    def admin_page_response(self, page: object) -> object:
        return page

    def render_preview(self, content_md: str) -> str:
        assert content_md
        return (
            '<p><img src="/api/public/posts/second-post/files/1/render" '
            'alt="封面"></p>'
        )


class FailIfListCalledContentService(FakeContentService):
    async def list_admin_posts(self, *, limit: int, offset: int) -> list[object]:
        raise AssertionError("post list service should not be called")


class FailIfMutationCalledContentService(FakeContentService):
    async def create_post(self, command: CreatePostCommand) -> object:
        raise AssertionError("post create service should not be called")

    async def publish_post(self, post_id: int) -> object:
        raise AssertionError("post publish service should not be called")

    async def delete_post(self, post_id: int) -> object:
        raise AssertionError("post delete service should not be called")

    async def delete_page(self, page_id: int) -> object:
        raise AssertionError("page delete service should not be called")


class FakeEncryptionSessionManager(PreparedResponseManagerMixin):
    def __init__(self, decrypted_payload: dict[str, object] | None = None) -> None:
        self.decrypted_payload = decrypted_payload or {}
        self.payload: dict[str, object] | None = None
        self.request_payload: EncryptedApiRequest | None = None

    async def encrypt_response(
        self,
        *,
        session_id: str,
        scope: str,
        profile: EncryptionProfile,
        payload: dict[str, object],
        esid: str | None = None,
        esid_salt_id: str | None = None,
        response_salt_id: str | None = None,
    ) -> EncryptedApiResponse:
        assert scope == "admin"
        self.payload = payload
        return EncryptedApiResponse(
            session_id=session_id,
            profile=profile,
            salt_id=response_salt_id or "test-response-salt",
            nonce="test-nonce",
            ciphertext="test-ciphertext",
        )

    async def encrypt_response_for_validated_session(
        self,
        *,
        session_id: str,
        scope: str,
        profile: EncryptionProfile,
        payload: dict[str, object],
        response_salt_id: str,
    ) -> EncryptedApiResponse:
        return await self.encrypt_response(
            session_id=session_id,
            scope=scope,
            profile=profile,
            payload=payload,
            response_salt_id=response_salt_id,
        )

    async def decrypt_request(
        self,
        *,
        session_id: str,
        scope: str,
        profile: EncryptionProfile,
        payload: EncryptedApiRequest,
        esid: str | None = None,
        esid_salt_id: str | None = None,
    ) -> dict[str, object]:
        assert session_id == "content-session"
        assert scope == "admin"
        assert profile == EncryptionProfile.CONTENT
        self.request_payload = payload
        return self.decrypted_payload

    async def validate_session(
        self,
        *,
        session_id: str,
        scope: str,
        profile: EncryptionProfile,
        esid: str | None = None,
        esid_salt_id: str | None = None,
    ) -> None:
        assert session_id == "content-session"
        assert scope == "admin"
        assert profile == EncryptionProfile.CONTENT


class FakeLogService:
    def __init__(self) -> None:
        self.audit_items: list[dict[str, object]] = []

    async def record_audit_log(self, **kwargs: object) -> None:
        self.audit_items.append(dict(kwargs))


def test_admin_posts_use_content_encryption_profile() -> None:
    client = TestClient(app)
    manager = FakeEncryptionSessionManager()
    app.dependency_overrides[get_current_admin_user] = lambda: AuthenticatedUser(
        id=1,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"],
    )
    app.dependency_overrides[get_content_service] = lambda: FakeContentService()
    app.dependency_overrides[get_encryption_session_manager] = lambda: manager

    try:
        response = client.get(
            "/api/admin/posts?limit=1",
            headers={
                "X-Encryption-Session": "content-session",
                "X-Encryption-Response-Salt": "test-response-salt",
            },
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json()["profile"] == "content-v1"
    assert manager.payload is not None
    assert manager.payload["items"][0]["slug"] == "first-post"


def test_admin_posts_reject_missing_encryption_session() -> None:
    client = TestClient(app)
    app.dependency_overrides[get_current_admin_user] = lambda: AuthenticatedUser(
        id=1,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"],
    )
    app.dependency_overrides[get_content_service] = lambda: (
        FailIfListCalledContentService()
    )
    app.dependency_overrides[get_encryption_session_manager] = (
        lambda: FakeEncryptionSessionManager()
    )

    try:
        response = client.get("/api/admin/posts?limit=1")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 400
    assert response.json()["detail"] == "missing encryption session"


@pytest.mark.parametrize(
    ("method", "path"),
    (
        ("POST", "/api/admin/posts/1/publish"),
        ("DELETE", "/api/admin/posts/1"),
        ("DELETE", "/api/admin/pages/1"),
    ),
)
def test_admin_content_mutations_validate_encryption_before_service(
    method: str,
    path: str,
) -> None:
    client = TestClient(app)
    client.cookies.set("blog_admin_csrf", "csrf-token")
    app.dependency_overrides[get_current_admin_user] = lambda: AuthenticatedUser(
        id=1,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"],
    )
    app.dependency_overrides[get_content_service] = lambda: (
        FailIfMutationCalledContentService()
    )
    app.dependency_overrides[get_encryption_session_manager] = (
        lambda: FakeEncryptionSessionManager()
    )
    app.dependency_overrides[get_log_service] = lambda: FakeLogService()

    try:
        response = client.request(
            method,
            path,
            headers={"X-CSRF-Token": "csrf-token"},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 400
    assert response.json()["detail"] == "missing encryption session"


def test_encrypted_mutation_requires_response_salt_before_service() -> None:
    client = TestClient(app)
    client.cookies.set("blog_admin_csrf", "csrf-token")
    manager = FakeEncryptionSessionManager(
        decrypted_payload={
            "title": "第二篇文章",
            "slug": "second-post",
            "content_md": "正文",
            "status": "draft",
            "visibility": "public",
        },
    )
    app.dependency_overrides[get_current_admin_user] = lambda: AuthenticatedUser(
        id=1,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"],
    )
    app.dependency_overrides[get_content_service] = lambda: (
        FailIfMutationCalledContentService()
    )
    app.dependency_overrides[get_encryption_session_manager] = lambda: manager
    app.dependency_overrides[get_log_service] = lambda: FakeLogService()

    try:
        response = client.post(
            "/api/admin/posts",
            headers={
                "X-CSRF-Token": "csrf-token",
                "X-Encryption-Session": "content-session",
            },
            json={
                "session_id": "content-session",
                "profile": "content-v1",
                "salt_id": "test-request-salt",
                "nonce": "test-nonce",
                "ciphertext": "test-ciphertext",
            },
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 400
    assert response.json()["detail"] == "missing encryption salt"


def test_create_admin_post_decrypts_content_request() -> None:
    client = TestClient(app)
    client.cookies.set("blog_admin_csrf", "csrf-token")
    logs = FakeLogService()
    manager = FakeEncryptionSessionManager(
        decrypted_payload={
            "title": "第二篇文章",
            "slug": "second-post",
            "summary": "摘要",
            "content_md": "正文",
            "status": "draft",
            "visibility": "public",
            "seo_keywords": "博客,发布",
            "category_names": ["技术"],
            "tag_names": ["FastAPI", "React"],
        },
    )
    app.dependency_overrides[get_current_admin_user] = lambda: AuthenticatedUser(
        id=1,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"],
    )
    app.dependency_overrides[get_content_service] = lambda: FakeContentService()
    app.dependency_overrides[get_encryption_session_manager] = lambda: manager
    app.dependency_overrides[get_log_service] = lambda: logs

    try:
        response = client.post(
            "/api/admin/posts",
            headers={
                "X-CSRF-Token": "csrf-token",
                "X-Encryption-Session": "content-session",
                "X-Encryption-Response-Salt": "test-response-salt",
            },
            json={
                "session_id": "content-session",
                "profile": "content-v1",
                "salt_id": "test-request-salt",
                "nonce": "test-nonce",
                "ciphertext": "test-ciphertext",
            },
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json()["profile"] == "content-v1"
    assert manager.request_payload is not None
    assert manager.payload is not None
    assert manager.payload["slug"] == "second-post"
    assert manager.payload["seo_keywords"] == "博客,发布"
    assert manager.payload["category_names"] == ["技术"]
    assert manager.payload["tag_names"] == ["FastAPI", "React"]
    assert logs.audit_items[0]["action"] == "post.create"
    assert logs.audit_items[0]["entity_type"] == "post"
    assert logs.audit_items[0]["entity_id"] == 2
    assert logs.audit_items[0]["after_json"] == {
        "status": "draft",
        "visibility": "public",
        "published_at_set": False,
        "content_mode": "markdown",
        "embed_count": 0,
    }
    assert "title" not in logs.audit_items[0]["after_json"]
    assert "slug" not in logs.audit_items[0]["after_json"]


def test_delete_admin_post_requires_csrf_and_records_audit() -> None:
    client = TestClient(app)
    client.cookies.set("blog_admin_csrf", "csrf-token")
    logs = FakeLogService()
    manager = FakeEncryptionSessionManager()
    app.dependency_overrides[get_current_admin_user] = lambda: AuthenticatedUser(
        id=1,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"],
    )
    app.dependency_overrides[get_content_service] = lambda: FakeContentService()
    app.dependency_overrides[get_encryption_session_manager] = lambda: manager
    app.dependency_overrides[get_log_service] = lambda: logs

    try:
        response = client.delete(
            "/api/admin/posts/1",
            headers={
                "X-CSRF-Token": "csrf-token",
                "X-Encryption-Session": "content-session",
                "X-Encryption-Response-Salt": "test-response-salt",
            },
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json()["profile"] == "content-v1"
    assert manager.payload is not None
    assert manager.payload["slug"] == "first-post"
    assert logs.audit_items[0]["action"] == "post.delete"
    assert logs.audit_items[0]["entity_type"] == "post"
    assert logs.audit_items[0]["entity_id"] == 1
    assert logs.audit_items[0]["after_json"]["deleted"] is True


def test_delete_admin_page_requires_csrf_and_records_audit() -> None:
    client = TestClient(app)
    client.cookies.set("blog_admin_csrf", "csrf-token")
    logs = FakeLogService()
    manager = FakeEncryptionSessionManager()
    app.dependency_overrides[get_current_admin_user] = lambda: AuthenticatedUser(
        id=1,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"],
    )
    app.dependency_overrides[get_content_service] = lambda: FakeContentService()
    app.dependency_overrides[get_encryption_session_manager] = lambda: manager
    app.dependency_overrides[get_log_service] = lambda: logs

    try:
        response = client.delete(
            "/api/admin/pages/1",
            headers={
                "X-CSRF-Token": "csrf-token",
                "X-Encryption-Session": "content-session",
                "X-Encryption-Response-Salt": "test-response-salt",
            },
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json()["profile"] == "content-v1"
    assert manager.payload is not None
    assert manager.payload["slug"] == "about"
    assert logs.audit_items[0]["action"] == "page.delete"
    assert logs.audit_items[0]["entity_type"] == "page"
    assert logs.audit_items[0]["entity_id"] == 1
    assert logs.audit_items[0]["after_json"]["deleted"] is True


def test_preview_admin_post_renders_current_markdown() -> None:
    client = TestClient(app)
    client.cookies.set("blog_admin_csrf", "csrf-token")
    manager = FakeEncryptionSessionManager(
        decrypted_payload={
            "slug": "second-post",
            "content_md": "![封面](/api/public/posts/second-post/files/1/render)",
        },
    )
    app.dependency_overrides[get_current_admin_user] = lambda: AuthenticatedUser(
        id=1,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"],
    )
    app.dependency_overrides[get_content_service] = lambda: FakeContentService()
    app.dependency_overrides[get_encryption_session_manager] = lambda: manager

    try:
        response = client.post(
            "/api/admin/posts/preview",
            headers={
                "X-CSRF-Token": "csrf-token",
                "X-Encryption-Session": "content-session",
                "X-Encryption-Response-Salt": "test-response-salt",
            },
            json={
                "session_id": "content-session",
                "profile": "content-v1",
                "salt_id": "test-request-salt",
                "nonce": "test-nonce",
                "ciphertext": "test-ciphertext",
            },
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json()["profile"] == "content-v1"
    assert manager.payload is not None
    assert manager.payload["content_mode"] == "markdown"
    assert manager.payload["embeds"] == []
    assert manager.payload["raw_doc"] is None
    content_html = str(manager.payload["content_html"])
    assert "/api/admin/files/1/preview?expires=" in content_html
    assert "token=" in content_html


def test_create_admin_post_with_embeds_and_html_mode_records_safe_audit() -> None:
    client = TestClient(app)
    client.cookies.set("blog_admin_csrf", "csrf-token")
    logs = FakeLogService()
    manager = FakeEncryptionSessionManager(
        decrypted_payload={
            "title": "原生交互文章",
            "slug": "raw-demo",
            "content_mode": "html",
            "content_md": "",
            "embeds": [
                {
                    "key": "chart-1",
                    "title": "图表",
                    "html": "<div>secret-embed-html</div>",
                    "css": ".a{color:red}",
                    "js": "console.log('secret-embed-js')",
                },
            ],
            "raw_doc": {
                "html": "<section>secret-raw-html</section>",
                "css": "section{padding:1rem}",
                "js": "console.log('secret-raw-js')",
            },
            "status": "draft",
            "visibility": "public",
        },
    )
    app.dependency_overrides[get_current_admin_user] = lambda: AuthenticatedUser(
        id=1,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"],
    )
    app.dependency_overrides[get_content_service] = lambda: FakeContentService()
    app.dependency_overrides[get_encryption_session_manager] = lambda: manager
    app.dependency_overrides[get_log_service] = lambda: logs

    try:
        response = client.post(
            "/api/admin/posts",
            headers={
                "X-CSRF-Token": "csrf-token",
                "X-Encryption-Session": "content-session",
                "X-Encryption-Response-Salt": "test-response-salt",
            },
            json={
                "session_id": "content-session",
                "profile": "content-v1",
                "salt_id": "test-request-salt",
                "nonce": "test-nonce",
                "ciphertext": "test-ciphertext",
            },
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert manager.payload is not None
    assert manager.payload["content_mode"] == "html"
    assert manager.payload["content_html"] == ""
    assert len(manager.payload["embeds"]) == 1
    assert manager.payload["raw_doc"]["html"] == "<section>secret-raw-html</section>"
    audit_after = logs.audit_items[0]["after_json"]
    assert audit_after == {
        "status": "draft",
        "visibility": "public",
        "published_at_set": False,
        "content_mode": "html",
        "embed_count": 1,
    }
    assert "secret-raw-html" not in str(audit_after)
    assert "secret-embed-js" not in str(audit_after)


@pytest.mark.parametrize(
    "bad_payload",
    [
        {
            "title": "空正文",
            "slug": "empty-md",
            "content_mode": "markdown",
            "content_md": "   ",
        },
        {
            "title": "缺原生文档",
            "slug": "missing-raw",
            "content_mode": "html",
            "content_md": "",
        },
        {
            "title": "重复组件键",
            "slug": "dup-key",
            "content_mode": "markdown",
            "content_md": "正文",
            "embeds": [
                {"key": "demo", "title": "A"},
                {"key": "demo", "title": "B"},
            ],
        },
        {
            "title": "非法外链",
            "slug": "bad-url",
            "content_mode": "markdown",
            "content_md": "正文",
            "embeds": [
                {
                    "key": "demo",
                    "title": "A",
                    "external_scripts": ["http://example.com/a.js"],
                },
            ],
        },
    ],
)
def test_create_admin_post_rejects_invalid_code_embed_payloads(
    bad_payload: dict[str, object],
) -> None:
    client = TestClient(app)
    client.cookies.set("blog_admin_csrf", "csrf-token")
    manager = FakeEncryptionSessionManager(decrypted_payload=bad_payload)
    app.dependency_overrides[get_current_admin_user] = lambda: AuthenticatedUser(
        id=1,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"],
    )
    app.dependency_overrides[get_content_service] = (
        lambda: FailIfMutationCalledContentService()
    )
    app.dependency_overrides[get_encryption_session_manager] = lambda: manager
    app.dependency_overrides[get_log_service] = lambda: FakeLogService()

    try:
        response = client.post(
            "/api/admin/posts",
            headers={
                "X-CSRF-Token": "csrf-token",
                "X-Encryption-Session": "content-session",
                "X-Encryption-Response-Salt": "test-response-salt",
            },
            json={
                "session_id": "content-session",
                "profile": "content-v1",
                "salt_id": "test-request-salt",
                "nonce": "test-nonce",
                "ciphertext": "test-ciphertext",
            },
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 422


def test_update_admin_post_maps_content_validation_error_to_422() -> None:
    client = TestClient(app)
    client.cookies.set("blog_admin_csrf", "csrf-token")
    manager = FakeEncryptionSessionManager(
        decrypted_payload={"content_mode": "html"},
    )
    app.dependency_overrides[get_current_admin_user] = lambda: AuthenticatedUser(
        id=1,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"],
    )
    app.dependency_overrides[get_content_service] = lambda: FakeContentService()
    app.dependency_overrides[get_encryption_session_manager] = lambda: manager
    app.dependency_overrides[get_log_service] = lambda: FakeLogService()

    try:
        response = client.patch(
            "/api/admin/posts/1",
            headers={
                "X-CSRF-Token": "csrf-token",
                "X-Encryption-Session": "content-session",
                "X-Encryption-Response-Salt": "test-response-salt",
            },
            json={
                "session_id": "content-session",
                "profile": "content-v1",
                "salt_id": "test-request-salt",
                "nonce": "test-nonce",
                "ciphertext": "test-ciphertext",
            },
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 422
    assert "raw_doc.html" in response.json()["detail"]


def test_preview_admin_post_signs_embeds_and_raw_doc_image_urls() -> None:
    client = TestClient(app)
    client.cookies.set("blog_admin_csrf", "csrf-token")
    manager = FakeEncryptionSessionManager(
        decrypted_payload={
            "slug": "second-post",
            "content_mode": "html",
            "content_md": "",
            "embeds": [
                {
                    "key": "card-1",
                    "title": "卡片",
                    "html": (
                        '<img src="/api/public/posts/second-post/files/2/render">'
                    ),
                    "css": (
                        ".bg{background:url("
                        "/api/public/posts/second-post/files/3/render)}"
                    ),
                    "js": (
                        "const raw = "
                        "'/api/public/posts/second-post/files/2/render';"
                    ),
                },
            ],
            "raw_doc": {
                "html": '<img src="/api/public/posts/second-post/files/4/render">',
                "css": (
                    "body{background:url("
                    "'/api/public/posts/second-post/files/5/render')}"
                ),
                "js": "const p = '/api/public/posts/second-post/files/4/render';",
            },
        },
    )
    app.dependency_overrides[get_current_admin_user] = lambda: AuthenticatedUser(
        id=1,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"],
    )
    app.dependency_overrides[get_content_service] = lambda: FakeContentService()
    app.dependency_overrides[get_encryption_session_manager] = lambda: manager

    try:
        response = client.post(
            "/api/admin/posts/preview",
            headers={
                "X-CSRF-Token": "csrf-token",
                "X-Encryption-Session": "content-session",
                "X-Encryption-Response-Salt": "test-response-salt",
            },
            json={
                "session_id": "content-session",
                "profile": "content-v1",
                "salt_id": "test-request-salt",
                "nonce": "test-nonce",
                "ciphertext": "test-ciphertext",
            },
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert manager.payload is not None
    assert manager.payload["content_mode"] == "html"
    assert manager.payload["content_html"] == ""
    embed = manager.payload["embeds"][0]
    assert "/api/admin/files/2/preview?expires=" in embed["html"]
    assert "/api/admin/files/3/preview?expires=" in embed["css"]
    assert "/api/public/posts/second-post/files/2/render" in embed["js"]
    raw_doc = manager.payload["raw_doc"]
    assert "/api/admin/files/4/preview?expires=" in raw_doc["html"]
    assert "/api/admin/files/5/preview?expires=" in raw_doc["css"]
    assert "/api/public/posts/second-post/files/4/render" in raw_doc["js"]
