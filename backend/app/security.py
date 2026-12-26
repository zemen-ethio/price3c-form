from passlib.context import CryptContext
import hashlib
import secrets
import pyotp
from itsdangerous import URLSafeTimedSerializer, BadSignature
from app.config import settings

# Use pbkdf2_sha256 to avoid bcrypt backend issues in sandbox; still secure for this app.
pwd = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")
serializer = URLSafeTimedSerializer(settings.secret_key, salt="session")


def hash_password(password: str) -> str:
    return pwd.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    return pwd.verify(password, hashed)


def make_session(payload: dict) -> str:
    return serializer.dumps(payload)


def read_session(token: str, max_age: int = 60 * 60 * 24 * 7) -> dict | None:
    try:
        return serializer.loads(token, max_age=max_age)
    except BadSignature:
        return None


def hash_key(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def new_api_key(prefix: str = "uaepc") -> tuple[str, str, str]:
    raw = f"{prefix}_{secrets.token_urlsafe(24)}"
    return raw, raw[:12], hash_key(raw)


def generate_totp_secret() -> str:
    return pyotp.random_base32()


def verify_totp(secret: str, code: str) -> bool:
    return pyotp.TOTP(secret).verify(code, valid_window=1)
