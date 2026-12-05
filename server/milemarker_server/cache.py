import asyncio
import time
from collections.abc import Awaitable, Callable


class TTLCache[T]:
    def __init__(self, ttl_seconds: float, clock: Callable[[], float] = time.monotonic) -> None:
        self.ttl = ttl_seconds
        self.clock = clock
        self.items: dict[str, tuple[float, T]] = {}

    def get(self, key: str) -> T | None:
        hit = self.items.get(key)
        if hit is None or hit[0] < self.clock():
            return None
        return hit[1]

    def put(self, key: str, value: T) -> None:
        self.items[key] = (self.clock() + self.ttl, value)


class RateLimiter:
    """Spaces calls at least `interval` seconds apart, across concurrent callers."""

    def __init__(
        self,
        interval: float,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self.interval = interval
        self.clock = clock
        self.sleep = sleep
        self.next_allowed = 0.0
        self.lock = asyncio.Lock()

    async def wait(self) -> None:
        async with self.lock:
            delay = self.next_allowed - self.clock()
            if delay > 0:
                await self.sleep(delay)
            self.next_allowed = self.clock() + self.interval
