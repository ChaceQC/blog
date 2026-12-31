from datetime import UTC, datetime
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.api.admin.dependencies import get_current_admin_user
from app.api.dependencies import (
    get_content_service,
    get_encryption_session_manager,
    get_file_service,
    get_log_service,
)
from app.core.config import get_settings
from app.core.encryption import EncryptionProfile
from app.main import app
from app.schemas.encryption import EncryptedApiResponse
from app.schemas.files import FILE_ACCESS_TOKEN_MAX_LENGTH
from app.services.auth import AuthenticatedUser
from app.services.content_read_models import PublicPostDetailRead
from app.services.file_read_models import PublicFileRead
from app.services.files import (
    FileAccessDeniedError,
    FileDownload,
    InvalidFileAccessTokenError,
    UploadFileCommand,
    create_admin_file_preview_token,
    create_article_render_token,
)
from tests.encryption_manager_helpers import PreparedResponseManagerMixin


def _assert_signed_cache_headers(response) -> None:
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["etag"]
    assert response.headers["cache-control"].startswith("private, max-age=")
    assert response.headers["cache-control"].endswith(", immutable")


def _file_item(status: str = "active", public_listed: bool = False) -> object:
    return SimpleNamespace(
        id=1,
        storage="local",
        bucket=None,
        object_key="public/2026/06/cover.png",
        public_url=None,
        original_name="cover.png",
        mime_type="image/png",
        extension="png",
        size_bytes=68,
        sha256="a" * 64,
        width=1,
        height=1,
        alt_text="封面图",
        uploader_id=1,
        visibility="public",
        public_listed=public_listed,
        status=status,
        usage_count=0,
        created_at=datetime(2026, 6, 16, tzinfo=UTC),
        updated_at=datetime(2026, 6, 16, tzinfo=UTC),
    )


def _png_bytes() -> bytes:
    return (
        b"\x89PNG\r\n\x1a\n"
        b"\x00\x00\x00\rIHDR"
        b"\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00"
        b"\x90wS\xde"
    )


class FakeFileService:
    async def list_admin_files(self, *, limit: int, offset: int) -> list[object]:
        return await self.list_files(limit=limit, offset=offset)

    async def list_files(self, *, limit: int, offset: int) -> list[object]:
        assert limit == 1
        assert offset == 0
        return [_file_item()]

    async def upload_file(self, command: UploadFileCommand) -> object:
        assert command.original_name == "cover.png"
        assert command.content_type == "image/png"
        assert command.data.startswith(b"\x89PNG")
        assert command.visibility == "public"
        assert command.public_listed is True
        assert command.alt_text == "封面图"
        assert command.uploader_id == 1
        return _file_item(public_listed=True)

    async def list_public_files(self, *, limit: int, offset: int) -> list[object]:
        assert limit == 1
        assert offset == 0
        return [
            PublicFileRead(
                id=1,
                original_name="cover.png",
                mime_type="image/png",
                extension="png",
                size_bytes=1024,
                width=640,
                height=360,
                alt_text="封面图",
                created_at=datetime(2026, 6, 16, tzinfo=UTC),
                updated_at=datetime(2026, 6, 16, tzinfo=UTC),
            ),
        ]

    async def count_public_files(self) -> int:
        return 1

    async def delete_file(self, file_id: int) -> object:
        assert file_id == 1
        return _file_item(status="deleted")

    async def create_temporary_access(
        self,
        *,
        file_id: int,
        secret_key: str,
        expires_seconds: int,
    ) -> object:
        assert file_id == 1
        assert secret_key
        assert expires_seconds > 0
        return SimpleNamespace(
            file=_file_item(),
            token="signed-token-value",
            expires_at=datetime(2026, 6, 16, tzinfo=UTC),
        )

    async def create_public_temporary_access(
        self,
        *,
        file_id: int,
        secret_key: str,
        expires_seconds: int,
    ) -> object:
        assert file_id == 1
        assert secret_key
        assert expires_seconds > 0
        return SimpleNamespace(
            file=_file_item(public_listed=True),
            token="public-signed-token",
            expires_at=datetime(2026, 6, 16, tzinfo=UTC),
        )


class FailIfUploadCalledFileService(FakeFileService):
    async def upload_file(self, command: UploadFileCommand) -> object:
        raise AssertionError("upload service should not be called")


class FailIfDeleteCalledFileService(FakeFileService):
    async def delete_file(self, file_id: int) -> object:
        raise AssertionError("delete service should not be called")


class FakeDownloadFileService:
    def __init__(self, path) -> None:
        self.path = path

    async def prepare_public_download(
        self,
        *,
        file_id: int,
        token: str,
        secret_key: str,
        upload_root,
    ) -> FileDownload:
        assert file_id == 1
        assert token == "signed-token-value"
        assert secret_key
        assert upload_root
        return FileDownload(
            path=self.path,
            media_type="image/png",
            filename="cover.png",
        )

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
    ) -> FileDownload:
        assert file_id == 1
        assert post_slug == "public-post"
        assert post_cover_file_id == 1
        assert "files/1/render" in post_content_md
        assert upload_root
        self.last_extra_contents = list(post_extra_contents)
        return FileDownload(
            path=self.path,
            media_type="image/png",
            filename="cover.png",
        )

    async def prepare_article_thumbnail(
        self,
        *,
        file_id: int,
        post_slug: str,
        post_cover_file_id: int | None,
        post_content_md: str,
        post_content_html: str,
        post_extra_contents=(),
        upload_root,
    ) -> FileDownload:
        assert file_id == 1
        assert post_slug == "public-post"
        assert post_cover_file_id == 1
        assert "files/1/render" in post_content_md
        assert upload_root
        self.last_extra_contents = list(post_extra_contents)
        return FileDownload(
            path=self.path,
            media_type="image/jpeg",
            filename="cover-thumb.jpg",
        )

    async def prepare_admin_thumbnail(
        self,
        *,
        file_id: int,
        upload_root,
    ) -> FileDownload:
        assert file_id == 1
        assert upload_root
        return FileDownload(
            path=self.path,
            media_type="image/jpeg",
            filename="cover-thumb.jpg",
        )

    async def prepare_admin_download(
        self,
        *,
        file_id: int,
        upload_root,
    ) -> FileDownload:
        assert file_id == 1
        assert upload_root
        return FileDownload(
            path=self.path,
            media_type="application/pdf",
            filename="private-note.pdf",
        )

    async def prepare_admin_preview(
        self,
        *,
        file_id: int,
        token: str,
        expires: int,
        secret_key: str,
        upload_root,
    ) -> FileDownload:
        assert file_id == 1
        assert token
        assert expires > 0
        assert secret_key
        assert upload_root
        return FileDownload(
            path=self.path,
            media_type="image/png",
            filename="cover.png",
        )


class FakeDeniedDownloadFileService:
    async def prepare_public_download(self, **_: object) -> FileDownload:
        raise InvalidFileAccessTokenError("invalid temporary file token")


class FailIfDownloadCalledFileService:
    async def prepare_public_download(self, **_: object) -> FileDownload:
        raise AssertionError("download service should not be called")


class FakeDeniedAdminDownloadFileService:
    async def prepare_admin_download(self, **_: object) -> FileDownload:
        raise FileAccessDeniedError("file is not downloadable")


class FakePublicFileContentService:
    async def get_public_post_by_slug(self, slug: str) -> PublicPostDetailRead:
        assert slug == "public-post"
        return PublicPostDetailRead(
            id=1,
            title="公开文章",
            slug=slug,
            summary="摘要",
            cover_file_id=1,
            word_count=8,
            view_count=0,
            like_count=0,
            comment_count=0,
            seo_title=None,
            seo_description="SEO 摘要",
            seo_keywords=None,
            category_names=["技术"],
            tag_names=["FastAPI"],
            published_at=datetime(2026, 6, 16, tzinfo=UTC),
            updated_at=datetime(2026, 6, 16, tzinfo=UTC),
            content_md="![封面](/api/public/posts/public-post/files/1/render)",
            content_html=(
                '<p><img src="/api/public/posts/public-post/files/1/render" '
                'alt="封面"></p>'
            ),
        )


class FakeLogService:
    def __init__(self) -> None:
        self.items: list[dict[str, object]] = []
        self.audit_items: list[dict[str, object]] = []

    async def record_access_log(self, **kwargs: object) -> None:
        self.items.append(dict(kwargs))

    async def record_audit_log(self, **kwargs: object) -> None:
        self.audit_items.append(dict(kwargs))


class FakeEncryptionSessionManager(PreparedResponseManagerMixin):
    def __init__(self, session_id: str = "content-session") -> None:
        self.session_id = session_id
        self.expected_scope = "public" if session_id == "public-session" else "admin"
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
        assert session_id == self.session_id
        assert scope == self.expected_scope
        assert profile == EncryptionProfile.CONTENT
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

    async def validate_session(
        self,
        *,
        session_id: str,
        scope: str,
        profile: EncryptionProfile,
        esid: str | None = None,
        esid_salt_id: str | None = None,
    ) -> None:
        assert session_id == self.session_id
        assert scope == self.expected_scope
        assert profile == EncryptionProfile.CONTENT


class SmallUploadSettings:
    upload_max_size_bytes = 8


def override_admin_user() -> AuthenticatedUser:
    return AuthenticatedUser(
        id=1,
        username="admin",
        display_name="管理员",
        roles=["super_admin"],
        permissions=["*"],
    )


def override_file_service() -> FakeFileService:
    return FakeFileService()

__all__ = (
    "AuthenticatedUser",
    "EncryptedApiResponse",
    "EncryptionProfile",
    "FILE_ACCESS_TOKEN_MAX_LENGTH",
    "FailIfDownloadCalledFileService",
    "FailIfDeleteCalledFileService",
    "FailIfUploadCalledFileService",
    "FakeDeniedAdminDownloadFileService",
    "FakeDeniedDownloadFileService",
    "FakeDownloadFileService",
    "FakeEncryptionSessionManager",
    "FakeFileService",
    "FakeLogService",
    "FakePublicFileContentService",
    "FileAccessDeniedError",
    "FileDownload",
    "InvalidFileAccessTokenError",
    "PublicFileRead",
    "PublicPostDetailRead",
    "SimpleNamespace",
    "SmallUploadSettings",
    "TestClient",
    "UTC",
    "UploadFileCommand",
    "_assert_signed_cache_headers",
    "_file_item",
    "_png_bytes",
    "app",
    "create_admin_file_preview_token",
    "create_article_render_token",
    "datetime",
    "get_content_service",
    "get_current_admin_user",
    "get_encryption_session_manager",
    "get_file_service",
    "get_log_service",
    "get_settings",
    "override_admin_user",
    "override_file_service",
)
