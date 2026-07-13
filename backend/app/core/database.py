from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from inspect import isawaitable

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings

settings = get_settings()

engine = create_async_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_recycle=1800,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    expire_on_commit=False,
    autoflush=False,
)

TransactionCallback = Callable[[], Awaitable[None] | None]
_DEFER_COMMIT_KEY = "blog.defer_commit"


async def commit_session(session: AsyncSession) -> None:
    if session.info.get(_DEFER_COMMIT_KEY):
        await session.flush()
        return
    await session.commit()


class RequestTransaction:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self._active = False
        self._after_commit: list[TransactionCallback] = []
        self._after_rollback: list[TransactionCallback] = []

    @property
    def active(self) -> bool:
        return self._active

    def add_after_commit(self, callback: TransactionCallback) -> bool:
        if not self._active:
            return False
        self._after_commit.append(callback)
        return True

    def add_after_rollback(self, callback: TransactionCallback) -> bool:
        if not self._active:
            return False
        self._after_rollback.append(callback)
        return True

    def begin(self) -> None:
        if self._active:
            return
        self._active = True
        self.session.info[_DEFER_COMMIT_KEY] = True

    async def commit(self) -> None:
        if not self._active:
            raise RuntimeError("request transaction is not active")
        try:
            await self.session.commit()
        except BaseException:
            try:
                await self.session.rollback()
                await self._run_callbacks(self._after_rollback)
            finally:
                self._reset()
            raise
        try:
            await self._run_callbacks(self._after_commit)
        finally:
            self._reset()

    async def rollback(self) -> None:
        if not self._active:
            return
        try:
            await self.session.rollback()
            await self._run_callbacks(self._after_rollback)
        finally:
            self._reset()

    async def commit_result[T](self, result: T) -> T:
        await self.commit()
        return result

    @asynccontextmanager
    async def manage(self) -> AsyncIterator[None]:
        if self._active:
            yield
            return

        self.begin()
        try:
            yield
        except BaseException:
            await self.rollback()
            raise
        else:
            await self.commit()

    def _reset(self) -> None:
        self.session.info.pop(_DEFER_COMMIT_KEY, None)
        self._after_commit.clear()
        self._after_rollback.clear()
        self._active = False

    @staticmethod
    async def _run_callbacks(callbacks: list[TransactionCallback]) -> None:
        for callback in callbacks:
            try:
                result = callback()
                if isawaitable(result):
                    await result
            except Exception:
                continue


async def get_session() -> AsyncIterator[AsyncSession]:
    async with AsyncSessionLocal() as session:
        yield session


async def check_database() -> None:
    async with engine.connect() as connection:
        await connection.execute(text("SELECT 1"))
