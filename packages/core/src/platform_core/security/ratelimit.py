"""So'rovlar sonini cheklash (CLAUDE.md 4.5). Prod'da Redis, testda xotira."""

from __future__ import annotations

import time
from typing import Protocol

from redis.asyncio import Redis


class RateLimiter(Protocol):
    async def allow(self, key: str, *, limit: int, window_seconds: int) -> bool:
        """Shu oynada `limit` dan oshmagan bo'lsa True."""
        ...


class MemoryRateLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, tuple[int, int]] = {}

    async def allow(self, key: str, *, limit: int, window_seconds: int) -> bool:
        window = int(time.time()) // window_seconds
        last_window, count = self._hits.get(key, (window, 0))
        count = count + 1 if last_window == window else 1
        self._hits[key] = (window, count)
        return count <= limit

    def reset(self) -> None:
        self._hits.clear()


class RedisRateLimiter:
    def __init__(self, redis: Redis) -> None:
        self._redis = redis

    async def allow(self, key: str, *, limit: int, window_seconds: int) -> bool:
        bucket = f"rl:{key}:{int(time.time()) // window_seconds}"
        async with self._redis.pipeline(transaction=True) as pipe:
            pipe.incr(bucket)
            pipe.expire(bucket, window_seconds * 2)
            count, _ = await pipe.execute()
        return int(count) <= limit
