from typing import Any

from app.core.encryption import EncryptionProfile
from app.schemas.encryption import EncryptedApiResponse
from app.services.encryption import PreparedResponseEncryption


class PreparedResponseManagerMixin:
    async def prepare_response(
        self,
        *,
        session_id: str,
        scope: str,
        profile: EncryptionProfile,
        response_salt_id: str,
        **_: object,
    ) -> PreparedResponseEncryption:
        return _prepared_response(
            session_id=session_id,
            scope=scope,
            profile=profile,
            response_salt_id=response_salt_id,
        )

    async def prepare_response_for_validated_session(
        self,
        *,
        session_id: str,
        scope: str,
        profile: EncryptionProfile,
        response_salt_id: str,
    ) -> PreparedResponseEncryption:
        return _prepared_response(
            session_id=session_id,
            scope=scope,
            profile=profile,
            response_salt_id=response_salt_id,
        )

    def encrypt_prepared_response(
        self,
        *,
        prepared: PreparedResponseEncryption,
        payload: dict[str, Any],
    ) -> EncryptedApiResponse:
        self.payload = payload
        return EncryptedApiResponse(
            session_id=prepared.session_id,
            profile=prepared.profile,
            salt_id=prepared.response_salt_id,
            nonce="test-nonce",
            ciphertext="test-ciphertext",
        )


def _prepared_response(
    *,
    session_id: str,
    scope: str,
    profile: EncryptionProfile,
    response_salt_id: str,
) -> PreparedResponseEncryption:
    return PreparedResponseEncryption(
        session_id=session_id,
        scope=scope,  # type: ignore[arg-type]
        profile=profile,
        key_material=b"test-key-material",
        context_seed=b"test-context-seed",
        response_salt_id=response_salt_id,
        response_salt=b"test-response-salt",
    )
