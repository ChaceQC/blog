from inspect import getsource, signature
from typing import cast

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.admin import (
    code_components,
    comments,
    content_pages,
    content_posts,
    file_management,
    friend_links,
    link_groups,
    settings,
    site_nav,
)
from app.api.admin.dependencies import get_current_admin_user
from app.api.dependencies import (
    get_content_service,
    get_encryption_session_manager,
    get_log_service,
)
from app.core.database import RequestTransaction, commit_session, get_session
from app.main import app
from app.services.auth import AuthenticatedUser
from tests.test_admin_content_api import (
    FakeContentService,
    FakeEncryptionSessionManager,
    FakeLogService,
)


class FakeSession:
    def __init__(self, *, fail_commit: bool = False) -> None:
        self.info: dict[str, object] = {}
        self.fail_commit = fail_commit
        self.flush_count = 0
        self.commit_count = 0
        self.rollback_count = 0

    async def flush(self) -> None:
        self.flush_count += 1

    async def commit(self) -> None:
        self.commit_count += 1
        if self.fail_commit:
            raise RuntimeError("commit failed")

    async def rollback(self) -> None:
        self.rollback_count += 1


@pytest.mark.anyio
async def test_request_transaction_defers_commits_and_runs_after_commit() -> None:
    fake = FakeSession()
    session = cast(AsyncSession, fake)
    transaction = RequestTransaction(session)
    callbacks: list[str] = []

    async with transaction.manage():
        await commit_session(session)
        await commit_session(session)
        assert transaction.add_after_commit(lambda: callbacks.append("committed"))
        assert fake.commit_count == 0

    assert fake.flush_count == 2
    assert fake.commit_count == 1
    assert fake.rollback_count == 0
    assert callbacks == ["committed"]


@pytest.mark.anyio
async def test_request_transaction_rolls_back_and_runs_cleanup() -> None:
    fake = FakeSession()
    session = cast(AsyncSession, fake)
    transaction = RequestTransaction(session)
    callbacks: list[str] = []

    with pytest.raises(RuntimeError, match="business failed"):
        async with transaction.manage():
            await commit_session(session)
            assert transaction.add_after_rollback(
                lambda: callbacks.append("rolled-back"),
            )
            raise RuntimeError("business failed")

    assert fake.flush_count == 1
    assert fake.commit_count == 0
    assert fake.rollback_count == 1
    assert callbacks == ["rolled-back"]


def test_all_audited_admin_mutations_use_request_transaction() -> None:
    handlers = (
        code_components.create_code_component,
        code_components.update_code_component,
        code_components.delete_code_component,
        comments.review_admin_comment,
        comments.delete_admin_comment,
        content_pages.create_page,
        content_pages.update_page,
        content_pages.delete_page,
        content_posts.create_post,
        content_posts.update_post,
        content_posts.publish_post,
        content_posts.delete_post,
        file_management.upload_file,
        file_management.delete_file,
        friend_links.create_friend_link,
        friend_links.update_friend_link,
        friend_links.review_friend_link,
        friend_links.delete_friend_link,
        link_groups.create_friend_link_group,
        link_groups.update_friend_link_group,
        link_groups.create_site_nav_group,
        link_groups.update_site_nav_group,
        settings.update_setting,
        site_nav.create_site_nav_item,
        site_nav.update_site_nav_item,
        site_nav.delete_site_nav_item,
    )

    for handler in handlers:
        assert "_transaction" in signature(handler).parameters
        assert ".commit_result(" in getsource(handler)


def test_admin_mutation_reports_commit_failure_before_sending_success() -> None:
    fake = FakeSession(fail_commit=True)

    async def override_session():
        yield cast(AsyncSession, fake)

    app.dependency_overrides[get_session] = override_session
    app.dependency_overrides[get_current_admin_user] = lambda: AuthenticatedUser(
        id=1,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"],
    )
    app.dependency_overrides[get_content_service] = lambda: FakeContentService()
    app.dependency_overrides[get_encryption_session_manager] = lambda: (
        FakeEncryptionSessionManager()
    )
    app.dependency_overrides[get_log_service] = lambda: FakeLogService()
    client = TestClient(app, raise_server_exceptions=False)

    try:
        response = client.delete(
            "/api/admin/posts/1",
            headers={
                "X-CSRF-Token": "csrf-token",
                "X-Encryption-Session": "content-session",
                "X-Encryption-Response-Salt": "test-response-salt",
            },
            cookies={"blog_admin_csrf": "csrf-token"},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 500
    assert fake.commit_count == 1
    assert fake.rollback_count == 1
