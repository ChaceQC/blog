from collections.abc import Sequence
from dataclasses import dataclass
from hashlib import sha256
from hmac import new as hmac_new
from json import dumps
from typing import Protocol

from app.api.telemetry import (
    record_post_like_telemetry,
    record_post_view_telemetry,
)
from app.schemas.content import (
    PublicPostInteractionState,
    VisitorFingerprint,
    VisitorFingerprintLegacyRef,
)
from app.services.content_errors import ContentNotFoundError
from app.services.logs import AccessLogDedupeBackend, AccessLogDedupeRule
from app.services.visitor_fingerprint import (
    LEGACY_VISITOR_FINGERPRINT_VERSION,
    build_fingerprint_payload,
    build_risk_fingerprint_payload,
    build_risk_signal_payload,
)


class PostInteractionRiskLimited(Exception):
    pass


class PostInteractionRepositoryProtocol(Protocol):
    async def get_public_post_counts_by_slug(
        self,
        slug: str,
    ) -> tuple[int, int, int] | None: ...

    async def get_post_like_active(
        self,
        *,
        post_id: int,
        visitor_hash: str,
        fallback_visitor_hashes: Sequence[str] = (),
    ) -> bool | None: ...

    async def increment_post_view_count(self, *, post_id: int) -> None: ...

    async def set_post_like_state(
        self,
        *,
        post_id: int,
        visitor_hash: str,
        fingerprint_hash: str,
        risk_hash: str,
        liked: bool,
        fallback_visitor_hashes: Sequence[str] = (),
    ) -> bool: ...

    async def commit(self) -> None: ...


@dataclass(frozen=True)
class PostInteractionIdentity:
    visitor_hash: str
    fallback_visitor_hashes: tuple[str, ...]
    fingerprint_hash: str
    risk_hash: str


class PostInteractionService:
    def __init__(
        self,
        *,
        repository: PostInteractionRepositoryProtocol,
        dedupe_backend: AccessLogDedupeBackend,
        secret_key: str,
        view_dedupe_seconds: int,
        like_risk_window_seconds: int,
        telemetry: object | None = None,
    ) -> None:
        self.repository = repository
        self._dedupe_backend = dedupe_backend
        self._secret_key = secret_key
        self._view_dedupe_seconds = view_dedupe_seconds
        self._like_risk_window_seconds = like_risk_window_seconds
        self._telemetry = telemetry

    async def record_view(
        self,
        *,
        slug: str,
        fingerprint: VisitorFingerprint,
        client_ip: str | None,
        user_agent: str | None,
        accept_language: str | None,
    ) -> PublicPostInteractionState:
        counts = await self._require_counts(slug)
        post_id, _, _ = counts
        identity = self._identity(
            fingerprint=fingerprint,
            client_ip=client_ip,
            user_agent=user_agent,
            accept_language=accept_language,
        )
        recorded = self._should_record_view(post_id=post_id, identity=identity)
        if recorded:
            await self.repository.increment_post_view_count(post_id=post_id)
            await self.repository.commit()
        state = await self._state(slug=slug, identity=identity)
        self._record_view_telemetry(
            outcome="recorded" if recorded else "deduped",
            entity_id=post_id,
        )
        return state

    async def set_like(
        self,
        *,
        slug: str,
        fingerprint: VisitorFingerprint,
        liked: bool,
        client_ip: str | None,
        user_agent: str | None,
        accept_language: str | None,
    ) -> PublicPostInteractionState:
        counts = await self._require_counts(slug)
        post_id, _, _ = counts
        identity = self._identity(
            fingerprint=fingerprint,
            client_ip=client_ip,
            user_agent=user_agent,
            accept_language=accept_language,
        )
        current = await self.repository.get_post_like_active(
            post_id=post_id,
            visitor_hash=identity.visitor_hash,
            fallback_visitor_hashes=identity.fallback_visitor_hashes,
        )
        risk_limited = liked and current is None and not self._reserve_like_risk(
            post_id=post_id,
            identity=identity,
        )
        if risk_limited:
            self._record_like_telemetry(
                outcome="risk_limited",
                liked=liked,
                entity_id=post_id,
            )
            raise PostInteractionRiskLimited("post like risk limited")
        previous = current
        await self.repository.set_post_like_state(
            post_id=post_id,
            visitor_hash=identity.visitor_hash,
            fingerprint_hash=identity.fingerprint_hash,
            risk_hash=identity.risk_hash,
            liked=liked,
            fallback_visitor_hashes=identity.fallback_visitor_hashes,
        )
        await self.repository.commit()
        state = await self._state(slug=slug, identity=identity)
        outcome = _like_outcome(previous=previous, liked=liked)
        self._record_like_telemetry(
            outcome=outcome,
            liked=liked,
            entity_id=post_id,
        )
        return state

    async def _state(
        self,
        *,
        slug: str,
        identity: PostInteractionIdentity,
    ) -> PublicPostInteractionState:
        post_id, view_count, like_count = await self._require_counts(slug)
        liked = await self.repository.get_post_like_active(
            post_id=post_id,
            visitor_hash=identity.visitor_hash,
            fallback_visitor_hashes=identity.fallback_visitor_hashes,
        )
        return PublicPostInteractionState(
            view_count=view_count,
            like_count=like_count,
            liked=bool(liked),
        )

    async def _require_counts(self, slug: str) -> tuple[int, int, int]:
        counts = await self.repository.get_public_post_counts_by_slug(slug)
        if counts is None:
            raise ContentNotFoundError("post not found")
        return counts

    def _should_record_view(
        self,
        *,
        post_id: int,
        identity: PostInteractionIdentity,
    ) -> bool:
        if self._view_dedupe_seconds <= 0:
            return True
        return self._dedupe_backend.should_record(
            key=f"post-view:{post_id}:{identity.risk_hash}",
            rule=AccessLogDedupeRule(window_seconds=self._view_dedupe_seconds),
        )

    def _reserve_like_risk(
        self,
        *,
        post_id: int,
        identity: PostInteractionIdentity,
    ) -> bool:
        if self._like_risk_window_seconds <= 0:
            return True
        return self._dedupe_backend.should_record(
            key=f"post-like-risk:{post_id}:{identity.risk_hash}",
            rule=AccessLogDedupeRule(window_seconds=self._like_risk_window_seconds),
        )

    def _identity(
        self,
        *,
        fingerprint: VisitorFingerprint,
        client_ip: str | None,
        user_agent: str | None,
        accept_language: str | None,
    ) -> PostInteractionIdentity:
        fingerprint_payload = build_fingerprint_payload(fingerprint)
        risk_fingerprint_payload = build_risk_fingerprint_payload(fingerprint)
        fingerprint_hash = self._hmac("post:fingerprint", fingerprint_payload)
        risk_fingerprint_hash = self._hmac(
            "post:risk-fingerprint",
            risk_fingerprint_payload,
        )
        if fingerprint.version == LEGACY_VISITOR_FINGERPRINT_VERSION:
            visitor_hash = self._hmac("post:visitor", fingerprint_payload)
            fallback_visitor_hashes: tuple[str, ...] = ()
        else:
            visitor_hash = self._hmac(
                "post:visitor:v2",
                {"visitor_id": fingerprint.visitor_id},
            )
            fallback_visitor_hashes = self._legacy_visitor_hashes(
                fingerprint.legacy_fingerprints,
            )
        risk_hash = self._hmac(
            "post:risk",
            build_risk_signal_payload(
                client_ip=client_ip,
                user_agent=user_agent,
                accept_language=accept_language,
                risk_fingerprint_hash=risk_fingerprint_hash,
                version=fingerprint.version,
            ),
        )
        return PostInteractionIdentity(
            visitor_hash=visitor_hash,
            fallback_visitor_hashes=fallback_visitor_hashes,
            fingerprint_hash=fingerprint_hash,
            risk_hash=risk_hash,
        )

    def _legacy_visitor_hashes(
        self,
        legacy_fingerprints: Sequence[VisitorFingerprintLegacyRef],
    ) -> tuple[str, ...]:
        hashes: list[str] = []
        for legacy in legacy_fingerprints:
            legacy_hash = self._hmac(
                "post:visitor",
                {
                    "browser_hash": legacy.browser_hash,
                    "composite_hash": legacy.composite_hash,
                    "device_hash": legacy.device_hash,
                    "language": legacy.language,
                    "platform": legacy.platform,
                    "screen": legacy.screen,
                    "timezone": legacy.timezone,
                    "version": legacy.version,
                },
            )
            if legacy_hash not in hashes:
                hashes.append(legacy_hash)
        return tuple(hashes)

    def _record_view_telemetry(self, *, outcome: str, entity_id: int) -> None:
        if self._telemetry is None:
            return
        record_post_view_telemetry(
            self._telemetry,
            outcome=outcome,
            entity_id=entity_id,
        )

    def _record_like_telemetry(
        self,
        *,
        outcome: str,
        liked: bool,
        entity_id: int,
    ) -> None:
        if self._telemetry is None:
            return
        record_post_like_telemetry(
            self._telemetry,
            outcome=outcome,
            liked=liked,
            entity_id=entity_id,
        )

    def _hmac(self, namespace: str, payload: dict[str, object]) -> str:
        canonical = dumps(
            payload,
            ensure_ascii=False,
            separators=(",", ":"),
            sort_keys=True,
        )
        return hmac_new(
            self._secret_key.encode(),
            f"{namespace}:{canonical}".encode(),
            sha256,
        ).hexdigest()


def _like_outcome(*, previous: bool | None, liked: bool) -> str:
    if previous is None:
        return "changed" if liked else "noop"
    return "changed" if previous != liked else "noop"
