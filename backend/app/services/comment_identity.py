from dataclasses import dataclass
from hashlib import sha256
from hmac import compare_digest
from hmac import new as hmac_new
from json import dumps
from secrets import token_urlsafe

from app.schemas.content import VisitorFingerprint
from app.services.visitor_fingerprint import (
    build_fingerprint_payload,
    build_risk_fingerprint_payload,
    build_risk_signal_payload,
)


@dataclass(frozen=True)
class CommentIdentity:
    author_key_hash: str
    author_public_id: str
    fingerprint_hash: str
    risk_hash: str


class CommentIdentityService:
    def __init__(self, *, secret_key: str) -> None:
        self._secret_key = secret_key

    def create_delete_token(self) -> str:
        return token_urlsafe(32)

    def delete_token_hash(self, delete_token: str) -> str:
        return self._hmac_text("comment:delete", delete_token)

    def body_hash(self, body_text: str) -> str:
        return self._hmac_text("comment:body", body_text)

    def verify_delete_token(
        self,
        *,
        stored_hash: str | None,
        delete_token: str,
    ) -> bool:
        if stored_hash is None:
            return False
        return compare_digest(stored_hash, self.delete_token_hash(delete_token))

    def identity(
        self,
        *,
        post_id: int,
        author_secret_proof: str,
        fingerprint: VisitorFingerprint,
        client_ip: str | None,
        user_agent: str | None,
        accept_language: str | None,
    ) -> CommentIdentity:
        author_key_hash = self._hmac_text(
            "comment:author",
            author_secret_proof,
        )
        fingerprint_payload = build_fingerprint_payload(fingerprint)
        risk_fingerprint_payload = build_risk_fingerprint_payload(fingerprint)
        fingerprint_hash = self._hmac_json(
            "comment:fingerprint",
            fingerprint_payload,
        )
        risk_fingerprint_hash = self._hmac_json(
            "comment:risk-fingerprint",
            risk_fingerprint_payload,
        )
        risk_hash = self._hmac_json(
            "comment:risk",
            build_risk_signal_payload(
                client_ip=client_ip,
                user_agent=user_agent,
                accept_language=accept_language,
                risk_fingerprint_hash=risk_fingerprint_hash,
                version=fingerprint.version,
            ),
        )
        author_public_id = self._hmac_text(
            "comment:public",
            f"{post_id}:{author_key_hash}",
        )[:6].upper()
        return CommentIdentity(
            author_key_hash=author_key_hash,
            author_public_id=author_public_id,
            fingerprint_hash=fingerprint_hash,
            risk_hash=risk_hash,
        )

    def _hmac_text(self, namespace: str, value: str) -> str:
        return hmac_new(
            self._secret_key.encode(),
            f"{namespace}:{value}".encode(),
            sha256,
        ).hexdigest()

    def _hmac_json(self, namespace: str, payload: dict[str, object]) -> str:
        canonical = dumps(
            payload,
            ensure_ascii=False,
            separators=(",", ":"),
            sort_keys=True,
        )
        return self._hmac_text(namespace, canonical)
