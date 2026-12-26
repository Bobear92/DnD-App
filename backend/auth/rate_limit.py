"""Request throttles keyed on (client IP, email) — failed logins and password-reset requests (post-deploy T2 / T4).

``LOGIN``: after MAX_FAILURES failed logins for the same (IP, email) inside WINDOW_SECONDS, further attempts get 429 until
the oldest failure ages out; a successful login clears that key. ``FORGOT_PASSWORD``: at most 5 reset emails per
(IP, email) an hour, so the endpoint can't be used to flood someone's inbox. Keyed on IP + email so one attacker can't
lock a victim out from everywhere, and one shared IP (a household) doesn't lock out everyone on it. ``FEEDBACK``: at most
10 Feedback-button reports per user an hour (feedback/), keyed by the user id alone. ``SIGNUP_CODE``: at most 10 wrong
sign-up codes per IP in 15 minutes, keyed by the IP alone because a guesser can change the email every time.

In memory on purpose: production runs ONE Render instance, so a process-local dict is the whole picture; it resets on
restart/deploy, which only ever loosens it. If the backend is ever scaled out, move this to the database or Redis.
"""
import math
import time
from collections import defaultdict, deque
from threading import Lock

MAX_FAILURES = 10
WINDOW_SECONDS = 15 * 60


class Throttle:
    """At most ``limit`` events per key in any ``window`` seconds. A key is any parts — (IP, email) for the auth
    throttles, a user id for feedback; text parts are compared trimmed and case-blind, and a missing part (an unknown
    IP) counts as "unknown"."""

    def __init__(self, limit: int, window: int):
        self.limit = limit
        self.window = window
        self._events: dict[tuple, deque] = defaultdict(deque)
        self._lock = Lock()

    @staticmethod
    def _key(parts) -> tuple:
        return tuple("unknown" if p is None else p.strip().lower() if isinstance(p, str) else p for p in parts)

    def _prune(self, q: deque, now: float) -> None:
        while q and now - q[0] >= self.window:
            q.popleft()

    def retry_after(self, *key, now: float | None = None) -> int:
        """Seconds until another event is allowed; 0 = allowed now."""
        now = time.monotonic() if now is None else now
        with self._lock:
            q = self._events.get(self._key(key))
            if not q:
                return 0
            self._prune(q, now)
            if len(q) < self.limit:
                return 0
            return max(1, math.ceil(self.window - (now - q[0])))

    def record(self, *key, now: float | None = None) -> None:
        now = time.monotonic() if now is None else now
        with self._lock:
            q = self._events[self._key(key)]
            self._prune(q, now)
            q.append(now)

    def clear(self, *key) -> None:
        with self._lock:
            self._events.pop(self._key(key), None)

    def reset(self) -> None:
        with self._lock:
            self._events.clear()


LOGIN = Throttle(MAX_FAILURES, WINDOW_SECONDS)
FORGOT_PASSWORD = Throttle(5, 60 * 60)
FEEDBACK = Throttle(10, 60 * 60)
SIGNUP_CODE = Throttle(10, 15 * 60)


# The login throttle's original function API (auth/routes.py and the tests use these).
def retry_after(ip: str | None, email: str, now: float | None = None) -> int:
    return LOGIN.retry_after(ip, email, now=now)


def record_failure(ip: str | None, email: str, now: float | None = None) -> None:
    LOGIN.record(ip, email, now=now)


def record_success(ip: str | None, email: str) -> None:
    LOGIN.clear(ip, email)


def reset() -> None:
    """Clear every throttle (tests)."""
    LOGIN.reset()
    FORGOT_PASSWORD.reset()
    FEEDBACK.reset()
    SIGNUP_CODE.reset()
