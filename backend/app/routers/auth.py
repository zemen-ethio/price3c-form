from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session
from pydantic import BaseModel, field_validator
from urllib.parse import urlparse
import httpx
from app.db import get_db
from app import models
from app.config import settings
from app.security import hash_password, verify_password, make_session, read_session, generate_totp_secret, verify_totp

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])
COOKIE = "uaeprice_session"


def _client_ip(request: Request) -> str | None:
    xff = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    if xff:
        return xff
    return request.client.host if request.client else None


def verify_turnstile(token: str | None, request: Request, expected_action: str) -> None:
    secret = (settings.turnstile_secret or "").strip()
    if not secret:
        # Not configured yet: skip verification so rollout does not lock out users.
        # Set TURNSTILE_SECRET in backend env to enforce.
        return
    if not token or not isinstance(token, str) or len(token) > 2048:
        raise HTTPException(status_code=403, detail="Turnstile verification required")
    allowed_hostnames = {
        urlparse(o).hostname
        for o in settings.cors_origin_list()
        if urlparse(o).hostname
    }
    allowed_hostnames.update({"localhost", "127.0.0.1"})
    try:
        resp = httpx.post(
            "https://challenges.cloudflare.com/turnstile/v0/siteverify",
            data={
                "secret": secret,
                "response": token,
                **({"remoteip": _client_ip(request)} if _client_ip(request) else {}),
            },
            timeout=10.0,
        )
        resp.raise_for_status()
        result = resp.json()
    except Exception:
        raise HTTPException(status_code=403, detail="Turnstile verification failed")
    if not result.get("success"):
        raise HTTPException(status_code=403, detail="Turnstile verification failed")
    if result.get("action") != expected_action:
        raise HTTPException(status_code=403, detail="Turnstile action mismatch")
    hostname = result.get("hostname")
    if hostname not in allowed_hostnames:
        raise HTTPException(status_code=403, detail="Turnstile hostname mismatch")


def _cookie_secure(request: Request) -> bool:
    # Use secure cookies in production/HTTPS. Keeps local HTTP dev working.
    if settings.app_env == "production":
        return True
    xf_proto = (request.headers.get("x-forwarded-proto") or "").lower()
    return request.url.scheme == "https" or xf_proto == "https"


def get_current_user(request: Request, db: Session = Depends(get_db)) -> models.User:
    token = request.cookies.get(COOKIE)
    payload = read_session(token) if token else None
    if not payload:
        raise HTTPException(status_code=401, detail="Not authenticated")
    user = db.get(models.User, payload.get("uid"))
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return user


def require_admin(user: models.User = Depends(get_current_user)) -> models.User:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin required")
    return user


def require_merchant(user: models.User = Depends(get_current_user)) -> models.User:
    if user.role != "merchant":
        raise HTTPException(status_code=403, detail="Merchant required")
    return user


def get_merchant_context(user: models.User, db: Session) -> tuple[models.Merchant, models.MerchantUser]:
    mu = db.query(models.MerchantUser).filter(models.MerchantUser.user_id == user.id).first()
    if not mu:
        raise HTTPException(status_code=403, detail="Merchant membership missing")
    merchant = db.get(models.Merchant, mu.merchant_id)
    if not merchant:
        raise HTTPException(status_code=403, detail="Merchant missing")
    return merchant, mu


class SignupBody(BaseModel):
    email: str
    password: str
    merchant_name: str
    trade_license_no: str | None = None
    turnstile_token: str | None = None
    @field_validator('email')
    @classmethod
    def v(cls,v):
        v=v.strip().lower()
        if '@' not in v or '.' not in v.split('@')[-1]:
            raise ValueError('invalid email')
        return v

class LoginBody(BaseModel):
    email: str
    password: str
    totp_code: str | None = None
    turnstile_token: str | None = None
    @field_validator('email')
    @classmethod
    def v(cls,v):
        return v.strip().lower()

class TotpVerifyBody(BaseModel):
    code: str

@router.post("/signup")
def signup(body: SignupBody, request: Request, db: Session = Depends(get_db)):
    verify_turnstile(body.turnstile_token, request, "signup")
    email = body.email.lower().strip()
    if db.query(models.User).filter(models.User.email == email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    if len(body.password) < 10:
        raise HTTPException(status_code=400, detail="Password too short")
    merchant = models.Merchant(name=body.merchant_name.strip(), trade_license_no=(body.trade_license_no or "").strip() or None, status="pending", contact_email=email)
    db.add(merchant); db.flush()
    user = models.User(email=email, password_hash=hash_password(body.password), role="merchant", is_active=True)
    db.add(user); db.flush()
    db.add(models.MerchantUser(user_id=user.id, merchant_id=merchant.id, role="merchant_admin"))
    db.commit()
    return {"ok": True, "merchant_id": merchant.id, "status": merchant.status}

@router.post("/login")
def login(body: LoginBody, request: Request, response: Response, db: Session = Depends(get_db)):
    verify_turnstile(body.turnstile_token, request, "login")
    email = body.email.lower().strip()
    user = db.query(models.User).filter(models.User.email == email).first()
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="User disabled")
    if user.role == "admin" and user.totp_enabled:
        if not body.totp_code or not user.totp_secret or not verify_totp(user.totp_secret, body.totp_code):
            raise HTTPException(status_code=401, detail="2FA code required/invalid")
    token = make_session({"uid": user.id, "role": user.role})
    response.set_cookie(COOKIE, token, httponly=True, samesite="lax", secure=_cookie_secure(request), max_age=60*60*24*7, path="/")
    return {"ok": True, "role": user.role, "email": user.email, "totp_enabled": user.totp_enabled}

@router.post("/logout")
def logout(request: Request, response: Response):
    response.delete_cookie(COOKIE, path="/", httponly=True, samesite="lax", secure=_cookie_secure(request))
    return {"ok": True}

@router.get("/me")
def me(user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    out = {"id": user.id, "email": user.email, "role": user.role, "totp_enabled": user.totp_enabled}
    if user.role == "merchant":
        mu = db.query(models.MerchantUser).filter(models.MerchantUser.user_id == user.id).first()
        if mu:
            merchant = db.get(models.Merchant, mu.merchant_id)
            out["merchant"] = {"id": merchant.id, "name": merchant.name, "status": merchant.status} if merchant else None
    return out

@router.post("/2fa/setup")
def totp_setup(user: models.User = Depends(require_admin), db: Session = Depends(get_db)):
    if not user.totp_secret:
        user.totp_secret = generate_totp_secret()
        db.add(user); db.commit()
    otpauth = pyotp.TOTP(user.totp_secret).provisioning_uri(name=user.email, issuer_name="UAE PriceCompare")
    return {"secret": user.totp_secret, "otpauth_uri": otpauth}

@router.post("/2fa/verify")
def totp_verify(body: TotpVerifyBody, user: models.User = Depends(require_admin), db: Session = Depends(get_db)):
    if not user.totp_secret:
        raise HTTPException(status_code=400, detail="No TOTP setup")
    if not verify_totp(user.totp_secret, body.code):
        raise HTTPException(status_code=400, detail="Invalid code")
    user.totp_enabled = True
    db.add(user); db.commit()
    return {"ok": True, "totp_enabled": True}

