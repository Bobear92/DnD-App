"""Make a key for the feedback helper (docs/tickets/feedback-mcp.md).

    python make_feedback_key.py             # works for 90 days
    python make_feedback_key.py --days 30

Prints the key once, then the two backend settings. Nothing is saved anywhere: if the key is lost, make a new one.
The key is secret (never screenshot or paste it). The two settings are safe to share: the key can't be worked out from them.
"""
import argparse
import hashlib
import secrets
from datetime import datetime, timedelta, timezone

DEFAULT_DAYS = 90
MAX_DAYS = 365


def make_key(days: int = DEFAULT_DAYS) -> tuple[str, str, str]:
    """(the key, its SHA-256, the last day it works in UTC)."""
    key = "feedback_" + secrets.token_urlsafe(32)
    expires = datetime.now(timezone.utc).date() + timedelta(days=days)
    return key, hashlib.sha256(key.encode()).hexdigest(), expires.isoformat()


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Make a key for the feedback helper.")
    parser.add_argument("--days", type=int, default=DEFAULT_DAYS, help=f"how long it works (1-{MAX_DAYS})")
    args = parser.parse_args(argv)
    if not 1 <= args.days <= MAX_DAYS:
        parser.error(f"--days must be from 1 to {MAX_DAYS}")
    key, key_hash, expires = make_key(args.days)
    print("SECRET. Don't screenshot this or paste it into a chat. It is shown only once.")
    print("For the helper's own settings file:")
    print(f"  APP_FEEDBACK_KEY={key}")
    print()
    print("For the backend's settings (safe to share):")
    print(f"  FEEDBACK_KEY_HASH={key_hash}")
    print(f"  FEEDBACK_KEY_EXPIRES={expires}")


if __name__ == "__main__":
    main()
