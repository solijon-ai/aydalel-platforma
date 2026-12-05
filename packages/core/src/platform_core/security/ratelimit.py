"""So'rovlar sonini cheklash (CLAUDE.md 4.5). Prod'da Redis, testda xotira.

`allow` — qat'iy oyna (urinishlar soni). `add` — sirpanuvchi oyna hisoblagichi (masalan,
o'qilgan qatorlar soni): joriy oyna + oldingi oynaning qolgan ulushi.
"""

from __future__ import annotations

import time
from typing import Protocol

from redis.asyncio import Redis


class RateLimiter(Protocol):
    async def allow(self, key: str, *, limit: int, window_seconds: int) -> bool:
        """Shu oynada `limit` dan oshmagan bo'lsa True."""
        ...

    async def add(self, key: str, amount: int, *, window_seconds: int) -> int:
        """`amount` ni qo'shadi va oxirgi `window_seconds` dagi taxminiy jamini qaytaradi."""
        ...


def _sliding(current: int, previous: int, now: float, window_seconds: int) -> int:
    elapsed = (now % window_seconds) / window_seconds
    return int(current + previous * (1 - elapsed))


class MemoryRateLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, tuple[int, int]] = {}
        self._counts: dict[str, dict[int, int]] = {}

    async def allow(self, key: str, *, limit: int, window_seconds: int) -> bool:
        window = int(time.time()) // window_seconds
        last_window, count = self._hits.get(key, (window, 0))
        count = count + 1 if last_window == window else 1
        self._hits[key] = (window, count)
        return count <= limit

    async def add(self, key: str, amount: int, *, window_seconds: int) -> int:
        now = time.time()
        window = int(now) // window_seconds
        buckets = self._counts.setdefault(key, {})
        buckets[window] = buckets.get(window, 0) + amount
        for old in [b for b in buckets if b < window - 1]:
            del buckets[old]
        return _sliding(buckets[window], buckets.get(window - 1, 0), now, window_seconds)

    def reset(self) -> None:
        self._hits.clear()
        self._counts.clear()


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

    async def add(self, key: str, amount: int, *, window_seconds: int) -> int:
        now = time.time()
        window = int(now) // window_seconds
        current_key = f"rc:{key}:{window}"
        async with self._redis.pipeline(transaction=True) as pipe:
            pipe.incrby(current_key, amount)
            pipe.expire(current_key, window_seconds * 2)
            pipe.get(f"rc:{key}:{window - 1}")
            current, _, previous = await pipe.execute()
        return _sliding(int(current), int(previous or 0), now, window_seconds)
