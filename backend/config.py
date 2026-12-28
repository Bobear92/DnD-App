from pydantic_settings import BaseSettings
from functools import lru_cache

# Local dev frontends. Production sets ALLOWED_ORIGINS to the deployed frontend's URL.
DEV_ORIGINS = "http://localhost:3000,http://localhost:5173"


class Settings(BaseSettings):
    # Database
    database_url: str

    # JWT
    secret_key: str
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 30

    # App
    app_name: str = "Called to the Fire"  # shown in the account emails
    # Off unless an environment opts in: a production deploy must never inherit a debug default.
    debug: bool = False
    # Interactive API docs (/docs, /redoc, /openapi.json). Off unless an environment opts in (API_DOCS=true locally),
    # so production doesn't publish a map of every route. Liveness checks use /health, never /docs.
    api_docs: bool = False

    # D&D rules (characters, encounters, compendium, loot tables). false = their routes don't exist and every campaign is
    # world-building only, for admins too. Production sets false until the rules are ready; the frontend build has its own
    # twin, VITE_RULES_ENABLED.
    rules_enabled: bool = True

    # The code a new account needs (SIGNUP_CODE). Blank = anyone can sign up (local dev, tests, e2e). Only registering
    # checks it, so changing it never affects an existing account.
    signup_code: str = ""

    # The feedback helper's key (feedback/helper_key.py): its SHA-256, and the last day it works (YYYY-MM-DD, UTC).
    # Either one blank or unreadable = its routes answer 404. Plain strings on purpose: a typo must not stop startup.
    feedback_key_hash: str = ""
    feedback_key_expires: str = ""

    # CORS — comma-separated origins allowed to call the API from a browser (ALLOWED_ORIGINS).
    # A plain string, not a list, so the env var is "https://a.com,https://b.com" rather than JSON.
    allowed_origins: str = DEV_ORIGINS

    # Uploaded files (shared/file_storage.py). "local" = disk under UPLOADS_DIR (default backend/uploads),
    # served at /uploads. "r2" = a Cloudflare R2 bucket — required in production, where the disk is
    # wiped on every deploy. The frontend then reads files from the bucket's public URL (VITE_UPLOADS_URL).
    storage_backend: str = "local"
    uploads_dir: str = ""
    r2_account_id: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_bucket: str = ""

    # Outgoing email (shared/email.py). "console" logs messages instead of sending (dev/tests); "postmark" sends via
    # Postmark — production, with POSTMARK_SERVER_TOKEN and EMAIL_FROM (a verified sender on a domain you own).
    email_backend: str = "console"
    postmark_server_token: str = ""
    email_from: str = ""
    # Who is told about new accounts (blank = nobody).
    admin_notify_email: str = ""
    # The frontend's public URL, for links in emails (password reset). Production sets the site URL.
    frontend_url: str = "http://localhost:5173"
    # How long a password-reset link works.
    password_reset_minutes: int = 60

    @property
    def cors_origins(self) -> list[str]:
        """ALLOWED_ORIGINS split into a list. Trailing slashes are dropped because a browser's
        Origin header never has one, so "https://app.com/" would otherwise never match."""
        return [o.strip().rstrip("/") for o in self.allowed_origins.split(",") if o.strip()]

    class Config:
        env_file = ".env"
        case_sensitive = False

@lru_cache()
def get_settings():
    return Settings()

settings = get_settings()
