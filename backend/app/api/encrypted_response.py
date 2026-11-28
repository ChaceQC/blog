from fastapi import HTTPException, Request, status
from pydantic import BaseModel

from app.core.encryption import EncryptionProfile
from app.core.encryption_sid import ESID_COOKIE_NAME, encryption_sid_cookie_name
from app.schemas.encryption import (
    ENCRYPTION_SALT_ID_MAX_LENGTH,
    ENCRYPTION_SESSION_ID_MAX_LENGTH,
    EncryptedApiRequest,
    EncryptedApiResponse,
    EncryptionSessionScope,
    JsonObject,
)
from app.services.encryption import (
    EncryptionSessionError,
    EncryptionSessionManager,
    PreparedResponseEncryption,
)


async def encrypted_response(
    payload: BaseModel,
    *,
    request: Request,
    manager: EncryptionSessionManager,
    profile: EncryptionProfile,
    scope: EncryptionSessionScope = "admin",
) -> EncryptedApiResponse:
    prepared = await prepare_encrypted_response(
        request,
        manager=manager,
        profile=profile,
        scope=scope,
    )
    try:
        return manager.encrypt_prepared_response(
            prepared=prepared,
            payload=payload.model_dump(mode="json"),
        )
    except EncryptionSessionError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="invalid encryption session",
        ) from exc
    finally:
        request.state.encryption_response_preparation = None


def require_encryption_session(request: Request) -> str:
    session_id = request.headers.get("x-encryption-session")
    if session_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="missing encryption session",
        )
    if not session_id or len(session_id) > ENCRYPTION_SESSION_ID_MAX_LENGTH:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="invalid encryption session",
        )
    return session_id


async def validate_encryption_session(
    request: Request,
    *,
    manager: EncryptionSessionManager,
    profile: EncryptionProfile,
    scope: EncryptionSessionScope = "admin",
) -> None:
    await prepare_encrypted_response(
        request,
        manager=manager,
        profile=profile,
        scope=scope,
    )


async def prepare_encrypted_response(
    request: Request,
    *,
    manager: EncryptionSessionManager,
    profile: EncryptionProfile,
    scope: EncryptionSessionScope = "admin",
) -> PreparedResponseEncryption:
    session_id = require_encryption_session(request)
    if not _cached_validation(
        request,
        session_id=session_id,
        scope=scope,
        profile=profile,
    ):
        try:
            await manager.validate_session(
                session_id=session_id,
                esid=encryption_sid_from_request(request, session_id=session_id),
                esid_salt_id=encryption_esid_salt_id_from_request(request),
                scope=scope,
                profile=profile,
            )
            _cache_validation(
                request,
                session_id=session_id,
                scope=scope,
                profile=profile,
            )
        except EncryptionSessionError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="invalid encryption session",
            ) from exc

    response_salt_id = require_response_salt_id(request)
    cached_preparation = _cached_response_preparation(
        request,
        session_id=session_id,
        response_salt_id=response_salt_id,
        scope=scope,
        profile=profile,
    )
    if cached_preparation is not None:
        return cached_preparation

    try:
        prepared = await manager.prepare_response_for_validated_session(
            session_id=session_id,
            scope=scope,
            profile=profile,
            response_salt_id=response_salt_id,
        )
        request.state.encryption_response_preparation = prepared
        return prepared
    except EncryptionSessionError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="invalid encryption session",
        ) from exc


async def decrypt_encrypted_request(
    payload: EncryptedApiRequest,
    *,
    request: Request,
    manager: EncryptionSessionManager,
    profile: EncryptionProfile,
    scope: EncryptionSessionScope = "admin",
) -> JsonObject:
    session_id = require_encryption_session(request)
    try:
        decrypted = await manager.decrypt_request(
            session_id=session_id,
            esid=encryption_sid_from_request(request, session_id=session_id),
            esid_salt_id=encryption_esid_salt_id_from_request(request),
            scope=scope,
            profile=profile,
            payload=payload,
        )
        _cache_validation(request, session_id=session_id, scope=scope, profile=profile)
    except EncryptionSessionError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="invalid encrypted request",
        ) from exc
    await prepare_encrypted_response(
        request,
        manager=manager,
        profile=profile,
        scope=scope,
    )
    return decrypted


def encryption_sid_from_request(
    request: Request,
    *,
    session_id: str | None = None,
) -> str | None:
    resolved_session_id = (
        session_id
        if session_id is not None
        else request.headers.get("x-encryption-session")
    )
    if resolved_session_id:
        scoped_esid = request.cookies.get(
            encryption_sid_cookie_name(resolved_session_id),
        )
        if scoped_esid is not None:
            return scoped_esid
    return request.cookies.get(ESID_COOKIE_NAME)


def encryption_esid_salt_id_from_request(request: Request) -> str | None:
    salt_id = request.headers.get("x-encryption-esid-salt")
    if salt_id is None:
        return None
    if not salt_id or len(salt_id) > ENCRYPTION_SALT_ID_MAX_LENGTH:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="invalid encryption salt",
        )
    return salt_id


def mark_encryption_session_validated(
    request: Request,
    *,
    session_id: str,
    scope: EncryptionSessionScope,
    profile: EncryptionProfile,
) -> None:
    _cache_validation(request, session_id=session_id, scope=scope, profile=profile)


def require_response_salt_id(request: Request) -> str:
    salt_id = request.headers.get("x-encryption-response-salt")
    if salt_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="missing encryption salt",
        )
    if not salt_id or len(salt_id) > ENCRYPTION_SALT_ID_MAX_LENGTH:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="invalid encryption salt",
        )
    return salt_id


def _cache_validation(
    request: Request,
    *,
    session_id: str,
    scope: EncryptionSessionScope,
    profile: EncryptionProfile,
) -> None:
    request.state.encryption_validation = (session_id, scope, profile.value)


def _cached_validation(
    request: Request,
    *,
    session_id: str,
    scope: EncryptionSessionScope,
    profile: EncryptionProfile,
) -> bool:
    return getattr(request.state, "encryption_validation", None) == (
        session_id,
        scope,
        profile.value,
    )


def _cached_response_preparation(
    request: Request,
    *,
    session_id: str,
    response_salt_id: str,
    scope: EncryptionSessionScope,
    profile: EncryptionProfile,
) -> PreparedResponseEncryption | None:
    prepared = getattr(request.state, "encryption_response_preparation", None)
    if not isinstance(prepared, PreparedResponseEncryption):
        return None
    if (
        prepared.session_id != session_id
        or prepared.response_salt_id != response_salt_id
        or prepared.scope != scope
        or prepared.profile != profile
    ):
        return None
    return prepared
