"""The feedback helper's limited key (docs/tickets/feedback-mcp.md).

The helper is a program, not a person, so it never logs in: it sends a key in its own header, X-Feedback-Key, and this
module is the only code that reads it. The key opens the routes in helper_routes.py and nothing else.

Two settings turn it on. FEEDBACK_KEY_HASH is the SHA-256 of the key (the key itself is never stored) and
FEEDBACK_KEY_EXPIRES is the last day it works, YYYY-MM-DD in UTC. make_feedback_key.py makes both. If either is blank or
unreadable the routes answer 404, as if they did not exist; a bad value is logged and never stops the app from starting.

SHA-256 rather than bcrypt: bcrypt is slow to protect passwords people can guess. The key is 32 random bytes, so there is
nothing to guess.
"""
import hashlib
import hmac
import logging
import re
from datetime import date, datetime, timezone
from typing import NamedTuple, Optional

from fastapi import Header, HTTPException, status

from config import settings

log = logging.getLogger(__name__)

HASH_FORMAT = re.compile(r"[0-9a-f]{64}")
EXPIRES_FORMAT = re.compile(r"\d{4}-\d{2}-\d{2}")


class KeySettings(NamedTuple):
    key_hash: str
    expires: date


def _today() -> date:
    return datetime.now(timezone.utc).date()


def read_key_settings() -> tuple[Optional[KeySettings], Optional[str]]:
    """(the settings, None) when the key is usable; (None, what is wrong) when it is not; (None, None) when it is
    simply off. The problem names the setting, never its value: someone may have pasted the key itself."""
    key_hash = settings.feedback_key_hash.strip().lower()
    expires_text = settings.feedback_key_expires.strip()
    if not key_hash and not expires_text:
        return None, None
    if not key_hash:
        return None, "FEEDBACK_KEY_HASH is blank"
    if not expires_text:
        return None, "FEEDBACK_KEY_EXPIRES is blank"
    if not HASH_FORMAT.fullmatch(key_hash):
        return None, "FEEDBACK_KEY_HASH is not a SHA-256 value (64 characters, 0-9 and a-f)"
    try:
        if not EXPIRES_FORMAT.fullmatch(expires_text):
            raise ValueError
        expires = date.fromisoformat(expires_text)
    except ValueError:
        return None, "FEEDBACK_KEY_EXPIRES is not a date like 2027-03-31"
    return KeySettings(key_hash, expires), None


def log_key_problems() -> None:
    """Called once at startup, so a typo in the settings is explained in the log instead of looking like a missing route."""
    key, problem = read_key_settings()
    if problem:
        log.warning("The feedback helper's routes are off: %s", problem)
    elif key and _today() > key.expires:
        log.warning("The feedback helper's key has expired (FEEDBACK_KEY_EXPIRES)")


def require_feedback_key(x_feedback_key: Optional[str] = Header(None)) -> None:
    """Let the request through only with the right, unexpired key. A missing, wrong and expired key get one reply."""
    key, _ = read_key_settings()
    if key is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)  # the same body as an address that doesn't exist
    given_hash = hashlib.sha256((x_feedback_key or "").encode()).hexdigest()
    # compare_digest takes the same time wherever the first difference is, so timing gives nothing away.
    matches = hmac.compare_digest(given_hash, key.key_hash)
    if matches and _today() > key.expires:
        log.warning("The feedback helper's key was refused: it has expired (FEEDBACK_KEY_EXPIRES)")
        matches = False
    if not x_feedback_key or not matches:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Feedback key refused")
