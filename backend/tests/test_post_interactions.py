from collections.abc import Sequence

import pytest

from app.schemas.content import VisitorFingerprint, VisitorFingerprintLegacyRef
from app.services.comment_identity import CommentIdentityService
from app.services.logs import InMemoryAccessLogDedupeBackend
from app.services.post_interactions import (
    PostInteractionRiskLimited,
    PostInteractionService,
)

CHROME_135_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/135.0.0.1 Safari/537.36"
)
CHROME_136_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/136.0.7103.48 Safari/537.36"
)
CHROME_137_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/137.0.0.1 Safari/537.36"
)


class FakePostInteractionRepository:
    def __init__(self) -> None:
        self.post_id = 1
        self.slug = "public-post"
        self.view_count = 10
        self.like_count = 2
        self.likes: dict[tuple[int, str], bool] = {}
        self.commit_count = 0

    async def get_public_post_counts_by_slug(
        self,
        slug: str,
    ) -> tuple[int, int, int] | None:
        if slug != self.slug:
            return None
        return self.post_id, self.view_count, self.like_count

    async def get_post_like_active(
        self,
        *,
        post_id: int,
        visitor_hash: str,
        fallback_visitor_hashes: Sequence[str] = (),
    ) -> bool | None:
        for candidate in (visitor_hash, *fallback_visitor_hashes):
            if (post_id, candidate) in self.likes:
                return self.likes[(post_id, candidate)]
        return None

    async def increment_post_view_count(self, *, post_id: int) -> None:
        assert post_id == self.post_id
        self.view_count += 1

    async def set_post_like_state(
        self,
        *,
        post_id: int,
        visitor_hash: str,
        fingerprint_hash: str,
        risk_hash: str,
        liked: bool,
        fallback_visitor_hashes: Sequence[str] = (),
    ) -> bool:
        assert post_id == self.post_id
        assert len(fingerprint_hash) == 64
        assert len(risk_hash) == 64
        key = (post_id, visitor_hash)
        previous = self.likes.get(key)
        if previous is None:
            for candidate in fallback_visitor_hashes:
                legacy_key = (post_id, candidate)
                if legacy_key in self.likes:
                    previous = self.likes.pop(legacy_key)
                    break
        if previous is None:
            if not liked:
                return False
            self.likes[key] = True
            self.like_count += 1
            return True
        if previous != liked:
            self.like_count = (
                self.like_count + 1 if liked else max(0, self.like_count - 1)
            )
        self.likes[key] = liked
        return liked

    async def commit(self) -> None:
        self.commit_count += 1


class FakeTelemetry:
    environment = "test"
    version = "1.0.0"

    def __init__(self) -> None:
        self.metrics: list[dict[str, object]] = []

    def record_metric(self, **kwargs: object) -> None:
        self.metrics.append(dict(kwargs))


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.mark.anyio
async def test_record_view_dedupes_incognito_visitor_id_rotation() -> None:
    repository = FakePostInteractionRepository()
    telemetry = FakeTelemetry()
    service = create_service(
        repository,
        view_dedupe_seconds=600,
        telemetry=telemetry,
    )
    fingerprint = visitor_fingerprint(visitor_id="visitor-id-alpha-0123456789")

    first = await service.record_view(
        slug="public-post",
        fingerprint=fingerprint,
        client_ip="203.0.113.8",
        user_agent=CHROME_135_UA,
        accept_language="zh-CN,zh;q=0.9",
    )
    second = await service.record_view(
        slug="public-post",
        fingerprint=visitor_fingerprint(
            visitor_id="visitor-id-bravo-0123456789",
            screen="2560x1440x24",
        ),
        client_ip="203.0.113.8",
        user_agent=CHROME_136_UA,
        accept_language="zh-CN,en-US;q=0.8",
    )

    assert first.view_count == 11
    assert second.view_count == 11
    assert repository.view_count == 11
    assert repository.commit_count == 1
    assert [
        metric["tags"]["outcome"]
        for metric in telemetry.metrics
        if metric["name"] == "blog.public.post.view.count"
    ] == ["recorded", "deduped"]


@pytest.mark.anyio
async def test_like_is_idempotent_target_state() -> None:
    repository = FakePostInteractionRepository()
    telemetry = FakeTelemetry()
    service = create_service(repository, telemetry=telemetry)
    fingerprint = visitor_fingerprint()

    first = await service.set_like(
        slug="public-post",
        fingerprint=fingerprint,
        liked=True,
        client_ip="203.0.113.8",
        user_agent=CHROME_135_UA,
        accept_language="zh-CN",
    )
    second = await service.set_like(
        slug="public-post",
        fingerprint=fingerprint,
        liked=True,
        client_ip="203.0.113.8",
        user_agent=CHROME_135_UA,
        accept_language="zh-CN",
    )
    removed = await service.set_like(
        slug="public-post",
        fingerprint=fingerprint,
        liked=False,
        client_ip="203.0.113.8",
        user_agent=CHROME_135_UA,
        accept_language="zh-CN",
    )

    assert first.like_count == 3
    assert second.like_count == 3
    assert removed.like_count == 2
    assert removed.liked is False
    assert [
        metric["tags"]["outcome"]
        for metric in telemetry.metrics
        if metric["name"] == "blog.public.post.like.count"
    ] == ["changed", "noop", "changed"]


@pytest.mark.anyio
async def test_like_state_stays_bound_to_visitor_id_when_environment_changes() -> None:
    repository = FakePostInteractionRepository()
    service = create_service(repository)

    liked = await service.set_like(
        slug="public-post",
        fingerprint=visitor_fingerprint(
            visitor_id="stable-visitor-id-0123456789",
            browser_hash="a" * 64,
            device_hash="b" * 64,
            composite_hash="c" * 64,
            screen="1536x864x24",
        ),
        liked=True,
        client_ip="203.0.113.8",
        user_agent=CHROME_135_UA,
        accept_language="zh-CN",
    )
    viewed = await service.record_view(
        slug="public-post",
        fingerprint=visitor_fingerprint(
            visitor_id="stable-visitor-id-0123456789",
            browser_hash="d" * 64,
            device_hash="e" * 64,
            composite_hash="f" * 64,
            screen="2560x1440x24",
        ),
        client_ip="198.51.100.12",
        user_agent=CHROME_136_UA,
        accept_language="en-US",
    )
    unliked = await service.set_like(
        slug="public-post",
        fingerprint=visitor_fingerprint(
            visitor_id="stable-visitor-id-0123456789",
            browser_hash="d" * 64,
            device_hash="e" * 64,
            composite_hash="f" * 64,
            screen="2560x1440x24",
        ),
        liked=False,
        client_ip="198.51.100.12",
        user_agent=CHROME_136_UA,
        accept_language="en-US",
    )

    assert liked.liked is True
    assert liked.like_count == 3
    assert viewed.liked is True
    assert unliked.liked is False
    assert unliked.like_count == 2
    assert len(repository.likes) == 1


@pytest.mark.anyio
async def test_legacy_web_v1_like_is_found_and_migrated_to_web_v2() -> None:
    repository = FakePostInteractionRepository()
    service = create_service(repository)
    legacy_v1 = VisitorFingerprint(
        version="web-v1",
        visitor_id="legacy-visitor-id-0123456789",
        browser_hash="1" * 64,
        device_hash="2" * 64,
        composite_hash="3" * 64,
        timezone="Asia/Shanghai",
        language="zh-CN",
        platform="Win32",
        screen="1536x864x24",
        created_at_ms=1782460800000,
    )

    first = await service.set_like(
        slug="public-post",
        fingerprint=legacy_v1,
        liked=True,
        client_ip="203.0.113.8",
        user_agent=CHROME_135_UA,
        accept_language="zh-CN",
    )
    assert first.liked is True
    assert first.like_count == 3

    upgraded_v2 = visitor_fingerprint(
        visitor_id="legacy-visitor-id-0123456789",
        legacy_fingerprints=[
            VisitorFingerprintLegacyRef(
                version="web-v1",
                browser_hash="1" * 64,
                device_hash="2" * 64,
                composite_hash="3" * 64,
                timezone="Asia/Shanghai",
                language="zh-CN",
                platform="Win32",
                screen="1536x864x24",
            ),
        ],
    )
    viewed_after_upgrade = await service.record_view(
        slug="public-post",
        fingerprint=upgraded_v2,
        client_ip="203.0.113.8",
        user_agent=CHROME_136_UA,
        accept_language="zh-CN",
    )
    assert viewed_after_upgrade.liked is True

    unliked_after_upgrade = await service.set_like(
        slug="public-post",
        fingerprint=upgraded_v2,
        liked=False,
        client_ip="203.0.113.8",
        user_agent=CHROME_136_UA,
        accept_language="zh-CN",
    )
    assert unliked_after_upgrade.liked is False
    assert unliked_after_upgrade.like_count == 2
    assert len(repository.likes) == 1

    # 迁移到 web-v2 后，即使不再携带 legacy_fingerprints 也能继续命中同一记录。
    reliked = await service.set_like(
        slug="public-post",
        fingerprint=visitor_fingerprint(
            visitor_id="legacy-visitor-id-0123456789",
            screen="2560x1440x24",
        ),
        liked=True,
        client_ip="203.0.113.8",
        user_agent=CHROME_137_UA,
        accept_language="zh-CN",
    )
    assert reliked.liked is True
    assert reliked.like_count == 3
    assert len(repository.likes) == 1


@pytest.mark.anyio
async def test_unlike_without_existing_like_reports_noop() -> None:
    repository = FakePostInteractionRepository()
    telemetry = FakeTelemetry()
    service = create_service(repository, telemetry=telemetry)

    state = await service.set_like(
        slug="public-post",
        fingerprint=visitor_fingerprint(),
        liked=False,
        client_ip="203.0.113.8",
        user_agent="pytest-browser",
        accept_language="zh-CN",
    )

    assert state.like_count == 2
    assert state.liked is False
    assert telemetry.metrics[0]["name"] == "blog.public.post.like.count"
    assert telemetry.metrics[0]["tags"]["outcome"] == "noop"


@pytest.mark.anyio
async def test_like_risk_window_blocks_incognito_visitor_id_rotation() -> None:
    repository = FakePostInteractionRepository()
    telemetry = FakeTelemetry()
    service = create_service(
        repository,
        like_risk_window_seconds=86400,
        telemetry=telemetry,
    )

    await service.set_like(
        slug="public-post",
        fingerprint=visitor_fingerprint(visitor_id="visitor-id-one-0123456789"),
        liked=True,
        client_ip="203.0.113.8",
        user_agent=CHROME_135_UA,
        accept_language="zh-CN,zh;q=0.9",
    )

    with pytest.raises(PostInteractionRiskLimited):
        await service.set_like(
            slug="public-post",
            fingerprint=visitor_fingerprint(
                visitor_id="visitor-id-two-0123456789",
                screen="2560x1440x24",
            ),
            liked=True,
            client_ip="203.0.113.8",
            user_agent=CHROME_136_UA,
            accept_language="zh-CN,en;q=0.8",
        )

    assert repository.like_count == 3
    assert len(repository.likes) == 1
    assert [
        metric["tags"]["outcome"]
        for metric in telemetry.metrics
        if metric["name"] == "blog.public.post.like.count"
    ] == ["changed", "risk_limited"]


def test_comment_identity_risk_hash_ignores_minor_ua_and_screen_changes() -> None:
    service = CommentIdentityService(
        secret_key="test-secret-key-with-at-least-32-chars",
    )
    first = service.identity(
        post_id=1,
        author_secret_proof="a" * 64,
        fingerprint=visitor_fingerprint(screen="1536x864x24"),
        client_ip="203.0.113.8",
        user_agent=CHROME_135_UA,
        accept_language="zh-CN,zh;q=0.9",
    )
    second = service.identity(
        post_id=1,
        author_secret_proof="a" * 64,
        fingerprint=visitor_fingerprint(
            visitor_id="rotated-visitor-id-0123456789",
            screen="2560x1440x24",
        ),
        client_ip="203.0.113.99",
        user_agent=CHROME_136_UA,
        accept_language="zh-Hans-CN,en-US;q=0.8",
    )

    assert first.risk_hash == second.risk_hash
    assert first.fingerprint_hash == second.fingerprint_hash


def create_service(
    repository: FakePostInteractionRepository,
    *,
    view_dedupe_seconds: int = 600,
    like_risk_window_seconds: int = 86400,
    telemetry: object | None = None,
) -> PostInteractionService:
    return PostInteractionService(
        repository=repository,
        dedupe_backend=InMemoryAccessLogDedupeBackend(),
        secret_key="test-secret-key-with-at-least-32-chars",
        view_dedupe_seconds=view_dedupe_seconds,
        like_risk_window_seconds=like_risk_window_seconds,
        telemetry=telemetry,
    )


def visitor_fingerprint(
    *,
    version: str = "web-v2",
    visitor_id: str = "local-visitor-id-0123456789",
    browser_hash: str = "a" * 64,
    device_hash: str = "b" * 64,
    composite_hash: str = "c" * 64,
    screen: str | None = "1536x864x24",
    legacy_fingerprints: Sequence[VisitorFingerprintLegacyRef] = (),
) -> VisitorFingerprint:
    return VisitorFingerprint(
        version=version,
        visitor_id=visitor_id,
        browser_hash=browser_hash,
        device_hash=device_hash,
        composite_hash=composite_hash,
        timezone="Asia/Shanghai",
        language="zh",
        platform="windows",
        screen=screen,
        created_at_ms=1782460800000,
        legacy_fingerprints=list(legacy_fingerprints),
    )
