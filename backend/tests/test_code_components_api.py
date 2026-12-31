from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app.api.admin.dependencies import get_current_admin_user
from app.api.dependencies import (
    get_code_component_service,
    get_content_service,
    get_encryption_session_manager,
    get_log_service,
)
from app.core.encryption import EncryptionProfile
from app.main import app
from app.providers.markdown import MarkdownRenderer
from app.schemas.content import PostEmbedBlock
from app.schemas.encryption import EncryptedApiRequest, EncryptedApiResponse
from app.services.auth import AuthenticatedUser
from app.services.code_components import (
    CODE_COMPONENT_KEY_MAX_LENGTH,
    CodeComponentService,
    deleted_component_key,
)
from app.services.content import ContentService, CreatePostCommand
from app.services.content_embeds import extract_embed_slot_keys
from tests.encryption_manager_helpers import PreparedResponseManagerMixin
from tests.test_content_service import FakeContentRepository


@dataclass
class FakeCodeComponent:
    id: int
    key: str
    title: str
    description: str | None
    category: str | None
    chrome: str
    payload_json: str
    author_id: int
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None = None


class InMemoryCodeComponentRepository:
    def __init__(self, content_repo: FakeContentRepository) -> None:
        self.content_repo = content_repo
        self.items: list[FakeCodeComponent] = []
        self._next_id = 1
        self.commit_count = 0

    async def list_components(
        self,
        *,
        limit: int,
        offset: int,
    ) -> Sequence[FakeCodeComponent]:
        active = [item for item in self.items if item.deleted_at is None]
        active.sort(key=lambda item: (item.updated_at, item.id), reverse=True)
        return active[offset : offset + limit]

    async def get_component(self, component_id: int) -> FakeCodeComponent | None:
        return next(
            (
                item
                for item in self.items
                if item.id == component_id and item.deleted_at is None
            ),
            None,
        )

    async def get_component_by_key(self, key: str) -> FakeCodeComponent | None:
        return next(
            (
                item
                for item in self.items
                if item.key == key and item.deleted_at is None
            ),
            None,
        )

    async def get_components_by_keys(
        self,
        keys: Sequence[str],
    ) -> list[FakeCodeComponent]:
        key_set = set(keys)
        return [
            item
            for item in self.items
            if item.deleted_at is None and item.key in key_set
        ]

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
    ) -> FakeCodeComponent:
        if any(item.key == key for item in self.items):
            raise AssertionError(f"unique constraint violation on key={key}")
        now = datetime(2026, 12, 31, 12, 0, self._next_id, tzinfo=UTC)
        component = FakeCodeComponent(
            id=self._next_id,
            key=key,
            title=title,
            description=description,
            category=category,
            chrome=chrome,
            payload_json=payload_json,
            author_id=author_id,
            created_at=now,
            updated_at=now,
        )
        self._next_id += 1
        self.items.append(component)
        return component

    async def list_markdown_posts_for_embed_usage(
        self,
    ) -> Sequence[tuple[str, str | None]]:
        return [
            (post.content_html, post.embeds_json)
            for post in self.content_repo.posts
            if post.deleted_at is None and post.content_mode == "markdown"
        ]

    async def commit(self) -> None:
        self.commit_count += 1

    async def refresh(self, instance: object) -> None:
        return None


class DualScopeFakeEncryptionManager(PreparedResponseManagerMixin):
    def __init__(self) -> None:
        self.decrypted_payload: dict[str, object] = {}
        self.payload: dict[str, object] | None = None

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
        return None


class FakeLogService:
    def __init__(self) -> None:
        self.audit_items: list[dict[str, object]] = []
        self.access_items: list[dict[str, object]] = []

    async def record_audit_log(self, **kwargs: object) -> None:
        self.audit_items.append(dict(kwargs))

    async def record_access_log(self, **kwargs: object) -> None:
        self.access_items.append(dict(kwargs))


def _encrypted_envelope() -> dict[str, object]:
    return {
        "session_id": "content-session",
        "profile": "content-v1",
        "salt_id": "test-request-salt",
        "nonce": "test-nonce",
        "ciphertext": "test-ciphertext",
    }


def _admin_headers() -> dict[str, str]:
    return {
        "X-CSRF-Token": "csrf-token",
        "X-Encryption-Session": "content-session",
        "X-Encryption-Response-Salt": "test-response-salt",
    }


def _public_headers() -> dict[str, str]:
    return {
        "X-Encryption-Session": "public-session",
        "X-Encryption-Response-Salt": "test-response-salt",
    }


def _make_admin(permissions: list[str] | None = None) -> AuthenticatedUser:
    return AuthenticatedUser(
        id=7,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"] if permissions is None else permissions,
    )


def _setup_test_env(
    *,
    permissions: list[str] | None = None,
) -> tuple[
    TestClient,
    ContentService,
    CodeComponentService,
    InMemoryCodeComponentRepository,
    DualScopeFakeEncryptionManager,
    FakeLogService,
]:
    content_repo = FakeContentRepository()
    content_service = ContentService(
        repository=content_repo,
        renderer=MarkdownRenderer(),
    )
    component_repo = InMemoryCodeComponentRepository(content_repo)
    component_service = CodeComponentService(repository=component_repo)
    manager = DualScopeFakeEncryptionManager()
    logs = FakeLogService()

    app.dependency_overrides[get_current_admin_user] = lambda: _make_admin(
        permissions=permissions,
    )
    app.dependency_overrides[get_content_service] = lambda: content_service
    app.dependency_overrides[get_code_component_service] = lambda: component_service
    app.dependency_overrides[get_encryption_session_manager] = lambda: manager
    app.dependency_overrides[get_log_service] = lambda: logs

    client = TestClient(app)
    client.cookies.set("blog_admin_csrf", "csrf-token")
    return (
        client,
        content_service,
        component_service,
        component_repo,
        manager,
        logs,
    )


def test_extract_embed_slot_keys_dedupes_and_filters_non_slots() -> None:
    html = (
        '<p>intro</p>'
        '<div class="post-embed-slot" data-embed-key="hero"></div>'
        '<div data-embed-key="chart_1" class="post-embed-slot"></div>'
        '<div class="post-embed-slot" data-embed-key="hero"></div>'
        '<div data-embed-key="plain-div"></div>'
        '<div class="other" data-embed-key="ignored-class"></div>'
        '<span class="post-embed-slot" data-embed-key="ignored-span"></span>'
        '<pre><code>&lt;div class="post-embed-slot" '
        'data-embed-key="escaped"&gt;&lt;/div&gt;</code></pre>'
    )

    assert extract_embed_slot_keys(html) == ["hero", "chart_1", "plain-div"]


def test_deleted_component_key_respects_max_length() -> None:
    long_key = "a" * CODE_COMPONENT_KEY_MAX_LENGTH
    released = deleted_component_key(long_key, 987654)

    assert len(released) <= CODE_COMPONENT_KEY_MAX_LENGTH
    assert released.endswith("-deleted-987654")


def test_code_components_crud_conflict_soft_delete_and_audit() -> None:
    client, _, _, repo, manager, logs = _setup_test_env()
    try:
        # 1. 创建共享组件（含首尾空白 description/category）
        manager.decrypted_payload = {
            "key": "demo-card",
            "title": "  演示卡片  ",
            "description": "  跨文章复用组件  ",
            "category": "   ",
            "chrome": "bare",
            "html": "<div class='card'>secret-html</div>",
            "css": ".card { color: red; }",
            "js": "console.log('secret-js')",
            "js_module": True,
            "external_styles": ["https://cdn.example.com/a.css"],
            "external_scripts": ["https://cdn.example.com/a.js"],
            "height": 320,
            "inherit_theme": False,
        }
        create_resp = client.post(
            "/api/admin/code-components",
            headers=_admin_headers(),
            json=_encrypted_envelope(),
        )
        assert create_resp.status_code == 200
        created = dict(manager.payload or {})
        assert created["id"] == 1
        assert created["key"] == "demo-card"
        assert created["title"] == "演示卡片"
        assert created["description"] == "跨文章复用组件"
        assert created["category"] is None
        assert created["chrome"] == "bare"
        assert created["js_module"] is True
        assert created["height"] == 320
        assert created["inherit_theme"] is False
        assert created["usage_count"] == 0
        assert logs.audit_items[-1]["action"] == "code_component.create"
        assert logs.audit_items[-1]["after_json"] == {
            "key": "demo-card",
            "chrome": "bare",
        }
        assert "secret-html" not in str(logs.audit_items[-1])
        assert "secret-js" not in str(logs.audit_items[-1])

        # 2. 同 key 冲突返回 409
        dup_resp = client.post(
            "/api/admin/code-components",
            headers=_admin_headers(),
            json=_encrypted_envelope(),
        )
        assert dup_resp.status_code == 409

        # 3. 列表与详情查询
        list_resp = client.get(
            "/api/admin/code-components",
            headers=_admin_headers(),
        )
        assert list_resp.status_code == 200
        assert len(manager.payload["items"]) == 1  # type: ignore[index]

        detail_resp = client.get(
            "/api/admin/code-components/1",
            headers=_admin_headers(),
        )
        assert detail_resp.status_code == 200
        assert manager.payload["key"] == "demo-card"  # type: ignore[index]

        # 4. 更新组件并校验审计字段
        manager.decrypted_payload = {
            "category": "  图表  ",
            "chrome": "card",
            "html": "<div>updated-secret-html</div>",
            "height": None,
        }
        update_resp = client.patch(
            "/api/admin/code-components/1",
            headers=_admin_headers(),
            json=_encrypted_envelope(),
        )
        assert update_resp.status_code == 200
        updated = dict(manager.payload or {})
        assert updated["category"] == "图表"
        assert updated["chrome"] == "card"
        assert updated["html"] == "<div>updated-secret-html</div>"
        assert updated["css"] == ".card { color: red; }"
        assert updated["height"] is None
        assert logs.audit_items[-1]["action"] == "code_component.update"
        assert logs.audit_items[-1]["after_json"] == {
            "key": "demo-card",
            "category": "图表",
            "chrome": "card",
            "changed_fields": ["category", "chrome", "height", "html"],
        }
        assert "updated-secret-html" not in str(logs.audit_items[-1])

        # 5. 软删除释放原 key，且可立即重建同名 key
        delete_resp = client.delete(
            "/api/admin/code-components/1",
            headers=_admin_headers(),
        )
        assert delete_resp.status_code == 200
        assert repo.items[0].deleted_at is not None
        assert repo.items[0].key == "demo-card-deleted-1"
        assert logs.audit_items[-1]["action"] == "code_component.delete"
        assert logs.audit_items[-1]["after_json"] == {
            "key": "demo-card",
            "category": "图表",
            "chrome": "card",
            "deleted": True,
        }

        missing_resp = client.get(
            "/api/admin/code-components/1",
            headers=_admin_headers(),
        )
        assert missing_resp.status_code == 404

        manager.decrypted_payload = {
            "key": "demo-card",
            "title": "重建组件",
            "html": "<p>reborn</p>",
        }
        recreate_resp = client.post(
            "/api/admin/code-components",
            headers=_admin_headers(),
            json=_encrypted_envelope(),
        )
        assert recreate_resp.status_code == 200
        assert manager.payload["id"] == 2  # type: ignore[index]
        assert manager.payload["key"] == "demo-card"  # type: ignore[index]
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "bad_payload",
    [
        {
            "key": "bad-http",
            "title": "非法外链",
            "external_scripts": ["http://example.com/a.js"],
        },
        {
            "key": "bad-style",
            "title": "非法样式外链",
            "external_styles": ["javascript:alert(1)"],
        },
        {
            "key": "oversized",
            "title": "超长代码",
            "html": "a" * 60_000,
            "css": "b" * 30_000,
            "js": "c" * 10_001,
        },
        {
            "key": "bad-height",
            "title": "非法高度",
            "height": 40,
        },
    ],
)
def test_code_component_create_rejects_invalid_payloads(
    bad_payload: dict[str, object],
) -> None:
    client, _, _, _, manager, _ = _setup_test_env()
    try:
        manager.decrypted_payload = bad_payload
        response = client.post(
            "/api/admin/code-components",
            headers=_admin_headers(),
            json=_encrypted_envelope(),
        )
        assert response.status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_code_component_update_validates_merged_code_size_and_urls() -> None:
    client, _, _, _, manager, _ = _setup_test_env()
    try:
        manager.decrypted_payload = {
            "key": "size-check",
            "title": "尺寸检测",
            "html": "a" * 60_000,
        }
        assert (
            client.post(
                "/api/admin/code-components",
                headers=_admin_headers(),
                json=_encrypted_envelope(),
            ).status_code
            == 200
        )

        # 合并后 html(60_000) + js(40_001) > 100_000，应返回 422
        manager.decrypted_payload = {"js": "j" * 40_001}
        oversized_resp = client.patch(
            "/api/admin/code-components/1",
            headers=_admin_headers(),
            json=_encrypted_envelope(),
        )
        assert oversized_resp.status_code == 422

        # 更新时拒绝非 https 外链
        manager.decrypted_payload = {
            "external_styles": ["http://cdn.example.com/a.css"],
        }
        bad_url_resp = client.patch(
            "/api/admin/code-components/1",
            headers=_admin_headers(),
            json=_encrypted_envelope(),
        )
        assert bad_url_resp.status_code == 422

        # 更新时拒绝将非可空字段显式置 null
        manager.decrypted_payload = {"title": None}
        null_title_resp = client.patch(
            "/api/admin/code-components/1",
            headers=_admin_headers(),
            json=_encrypted_envelope(),
        )
        assert null_title_resp.status_code == 422

        # 更新改 key 与其他组件冲突返回 409
        manager.decrypted_payload = {
            "key": "other-key",
            "title": "另一个组件",
        }
        assert (
            client.post(
                "/api/admin/code-components",
                headers=_admin_headers(),
                json=_encrypted_envelope(),
            ).status_code
            == 200
        )
        manager.decrypted_payload = {"key": "size-check"}
        conflict_resp = client.patch(
            "/api/admin/code-components/2",
            headers=_admin_headers(),
            json=_encrypted_envelope(),
        )
        assert conflict_resp.status_code == 409
    finally:
        app.dependency_overrides.clear()


def test_code_components_enforce_permissions_and_csrf() -> None:
    client, _, _, _, manager, _ = _setup_test_env(permissions=["post:read"])
    try:
        assert (
            client.get(
                "/api/admin/code-components",
                headers=_admin_headers(),
            ).status_code
            == 200
        )
        manager.decrypted_payload = {"key": "perm-test", "title": "权限测试"}
        assert (
            client.post(
                "/api/admin/code-components",
                headers=_admin_headers(),
                json=_encrypted_envelope(),
            ).status_code
            == 403
        )
    finally:
        app.dependency_overrides.clear()

    client, _, _, _, manager, _ = _setup_test_env(permissions=["post:write"])
    try:
        manager.decrypted_payload = {"key": "csrf-test", "title": "CSRF 测试"}
        no_csrf_headers = {
            "X-Encryption-Session": "content-session",
            "X-Encryption-Response-Salt": "test-response-salt",
        }
        assert (
            client.post(
                "/api/admin/code-components",
                headers=no_csrf_headers,
                json=_encrypted_envelope(),
            ).status_code
            == 403
        )
    finally:
        app.dependency_overrides.clear()


@pytest.mark.anyio
async def test_usage_count_and_public_preview_admin_isolation() -> None:
    client, content_service, _, _, manager, _ = _setup_test_env()
    try:
        # 创建两个共享组件
        manager.decrypted_payload = {
            "key": "shared-widget",
            "title": "共享组件 v1",
            "chrome": "card",
            "html": (
                '<div class="shared">v1 '
                '<img src="/api/public/posts/post-a/files/9/render"></div>'
            ),
            "css": ".shared{color:#111}",
        }
        assert (
            client.post(
                "/api/admin/code-components",
                headers=_admin_headers(),
                json=_encrypted_envelope(),
            ).status_code
            == 200
        )

        manager.decrypted_payload = {
            "key": "second-widget",
            "title": "次要共享组件",
            "html": "<section>second</section>",
        }
        assert (
            client.post(
                "/api/admin/code-components",
                headers=_admin_headers(),
                json=_encrypted_envelope(),
            ).status_code
            == 200
        )

        # 文章 A：引用两次 shared-widget 与一次 second-widget，无私有覆盖
        post_a = await content_service.create_post(
            CreatePostCommand(
                title="文章 A",
                slug="post-a",
                summary="摘要 A",
                content_md=(
                    "开头\n\n::embed[shared-widget]\n\n"
                    "::embed[shared-widget]\n\n::embed[second-widget]"
                ),
                author_id=7,
                status="published",
                visibility="public",
                cover_file_id=None,
                seo_title=None,
                seo_description=None,
            ),
        )

        # 文章 B：引用 shared-widget 但有私有覆盖，私有优先且不计入 usage_count
        post_b = await content_service.create_post(
            CreatePostCommand(
                title="文章 B",
                slug="post-b",
                summary="摘要 B",
                content_md="::embed[shared-widget]\n\n::embed[second-widget]",
                embeds=[
                    PostEmbedBlock(
                        key="shared-widget",
                        title="文章 B 私有版本",
                        html="<div>local-override</div>",
                    ),
                ],
                author_id=7,
                status="published",
                visibility="public",
                cover_file_id=None,
                seo_title=None,
                seo_description=None,
            ),
        )

        # 文章 C：引用 shared-widget，后续软删除 -> 不应计入 usage_count
        post_c = await content_service.create_post(
            CreatePostCommand(
                title="文章 C",
                slug="post-c",
                summary="摘要 C",
                content_md="::embed[shared-widget]",
                author_id=7,
                status="published",
                visibility="public",
                cover_file_id=None,
                seo_title=None,
                seo_description=None,
            ),
        )
        await content_service.delete_post(post_c.id)

        # 验证 usage_count：shared-widget 仅文章 A 计数 1，second-widget 计数 2
        assert (
            client.get(
                "/api/admin/code-components",
                headers=_admin_headers(),
            ).status_code
            == 200
        )
        usage_by_key = {
            item["key"]: item["usage_count"]
            for item in manager.payload["items"]  # type: ignore[index]
        }
        assert usage_by_key == {"shared-widget": 1, "second-widget": 2}

        # 公开详情 A：合并两个共享组件，且对图片路径做了公开签名
        resp_a = client.get("/api/public/posts/post-a", headers=_public_headers())
        assert resp_a.status_code == 200
        embeds_a = manager.payload["embeds"]  # type: ignore[index]
        assert [item["key"] for item in embeds_a] == [
            "shared-widget",
            "second-widget",
        ]
        assert embeds_a[0]["title"] == "共享组件 v1"
        assert (
            "/api/public/posts/post-a/files/9/render?expires="
            in embeds_a[0]["html"]
        )

        # 公开详情 B：私有同名优先，缺失的 second-widget 从共享库补齐
        resp_b = client.get("/api/public/posts/post-b", headers=_public_headers())
        assert resp_b.status_code == 200
        embeds_b = manager.payload["embeds"]  # type: ignore[index]
        assert [item["key"] for item in embeds_b] == [
            "shared-widget",
            "second-widget",
        ]
        assert embeds_b[0]["title"] == "文章 B 私有版本"
        assert embeds_b[0]["html"] == "<div>local-override</div>"
        assert embeds_b[1]["title"] == "次要共享组件"

        # 后台文章详情与列表：绝不混入共享组件
        admin_post_a = client.get(
            f"/api/admin/posts/{post_a.id}",
            headers=_admin_headers(),
        )
        assert admin_post_a.status_code == 200
        assert manager.payload["embeds"] == []  # type: ignore[index]

        admin_post_b = client.get(
            f"/api/admin/posts/{post_b.id}",
            headers=_admin_headers(),
        )
        assert admin_post_b.status_code == 200
        assert [
            item["key"]
            for item in manager.payload["embeds"]  # type: ignore[index]
        ] == ["shared-widget"]

        # 后台文章预览：自动合并正文引用的共享组件并签名预览图片，私有同名优先
        manager.decrypted_payload = {
            "slug": "post-a",
            "content_mode": "markdown",
            "content_md": "::embed[shared-widget]\n\n::embed[second-widget]",
            "embeds": [
                {
                    "key": "second-widget",
                    "title": "预览私有覆盖",
                    "html": "<p>preview-local</p>",
                },
            ],
        }
        preview_resp = client.post(
            "/api/admin/posts/preview",
            headers=_admin_headers(),
            json=_encrypted_envelope(),
        )
        assert preview_resp.status_code == 200
        preview_embeds = manager.payload["embeds"]  # type: ignore[index]
        assert [item["key"] for item in preview_embeds] == [
            "second-widget",
            "shared-widget",
        ]
        assert preview_embeds[0]["html"] == "<p>preview-local</p>"
        assert (
            "/api/admin/files/9/preview?expires=" in preview_embeds[1]["html"]
        )

        # 更新共享组件后，公开文章详情立刻拿到最新代码
        manager.decrypted_payload = {
            "title": "共享组件 v2",
            "html": "<div>v2-fresh</div>",
        }
        assert (
            client.patch(
                "/api/admin/code-components/1",
                headers=_admin_headers(),
                json=_encrypted_envelope(),
            ).status_code
            == 200
        )
        resp_a_v2 = client.get(
            "/api/public/posts/post-a",
            headers=_public_headers(),
        )
        assert resp_a_v2.status_code == 200
        embeds_a_v2 = manager.payload["embeds"]  # type: ignore[index]
        assert embeds_a_v2[0]["title"] == "共享组件 v2"
        assert embeds_a_v2[0]["html"] == "<div>v2-fresh</div>"

        # 软删除共享组件后，公开文章详情不再注入该组件
        assert (
            client.delete(
                "/api/admin/code-components/1",
                headers=_admin_headers(),
            ).status_code
            == 200
        )
        resp_a_after_del = client.get(
            "/api/public/posts/post-a",
            headers=_public_headers(),
        )
        assert resp_a_after_del.status_code == 200
        embeds_after_del = manager.payload["embeds"]  # type: ignore[index]
        assert [item["key"] for item in embeds_after_del] == ["second-widget"]
    finally:
        app.dependency_overrides.clear()
