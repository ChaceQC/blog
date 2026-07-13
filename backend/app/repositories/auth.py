from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import commit_session
from app.models.auth import (
    Permission,
    RefreshToken,
    Role,
    RolePermission,
    User,
    UserRole,
)
from app.models.log import LoginLog


@dataclass(frozen=True)
class Authorization:
    roles: set[str]
    permissions: set[str]


class AuthRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_user_by_username(self, username: str) -> User | None:
        result = await self.session.execute(
            select(User).where(User.username == username),
        )
        return result.scalar_one_or_none()

    async def get_user_by_id(self, user_id: int) -> User | None:
        result = await self.session.execute(
            select(User).where(User.id == user_id),
        )
        return result.scalar_one_or_none()

    async def get_authorization(self, user_id: int) -> Authorization:
        roles_result = await self.session.execute(
            select(Role.code)
            .join(UserRole, UserRole.role_id == Role.id)
            .where(UserRole.user_id == user_id),
        )
        permissions_result = await self.session.execute(
            select(Permission.code)
            .join(RolePermission, RolePermission.permission_id == Permission.id)
            .join(UserRole, UserRole.role_id == RolePermission.role_id)
            .where(UserRole.user_id == user_id),
        )
        return Authorization(
            roles=set(roles_result.scalars().all()),
            permissions=set(permissions_result.scalars().all()),
        )

    async def create_refresh_token(
        self,
        *,
        user_id: int,
        token_hash: str,
        family_id: str,
        parent_token_id: int | None,
        expires_at: datetime,
        note: str | None,
    ) -> RefreshToken:
        refresh_token = RefreshToken(
            user_id=user_id,
            token_hash=token_hash,
            family_id=family_id,
            parent_token_id=parent_token_id,
            expires_at=expires_at,
            note=note,
        )
        self.session.add(refresh_token)
        await self.session.flush()
        return refresh_token

    async def get_refresh_token_for_update(
        self,
        *,
        token_hash: str,
    ) -> RefreshToken | None:
        result = await self.session.execute(
            select(RefreshToken)
            .where(RefreshToken.token_hash == token_hash)
            .with_for_update(),
        )
        return result.scalar_one_or_none()

    async def revoke_refresh_token(
        self,
        *,
        token_id: int,
        revoked_at: datetime,
        reason: str,
    ) -> bool:
        result = await self.session.execute(
            update(RefreshToken)
            .where(
                RefreshToken.id == token_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(
                revoked_at=revoked_at,
                revocation_reason=reason,
            ),
        )
        await self.session.flush()
        return result.rowcount == 1

    async def revoke_refresh_token_family(
        self,
        *,
        family_id: str,
        revoked_at: datetime,
        reason: str,
    ) -> int:
        result = await self.session.execute(
            update(RefreshToken)
            .where(
                RefreshToken.family_id == family_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(
                revoked_at=revoked_at,
                revocation_reason=reason,
            ),
        )
        await self.session.flush()
        return int(result.rowcount or 0)

    async def touch_last_login(self, *, user_id: int, logged_in_at: datetime) -> None:
        user = await self.get_user_by_id(user_id)
        if user is not None:
            user.last_login_at = logged_in_at

    async def record_login_log(
        self,
        *,
        username: str,
        success: bool,
        user_id: int | None,
        ip: str | None,
        user_agent: str | None,
        reason: str | None,
    ) -> None:
        self.session.add(
            LoginLog(
                username=username,
                success=success,
                user_id=user_id,
                ip=ip,
                user_agent=user_agent,
                reason=reason,
            ),
        )

    async def commit(self) -> None:
        await commit_session(self.session)
