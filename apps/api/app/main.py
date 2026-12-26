from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from app.config import settings
from app.db import engine, SessionLocal, Base
from app import models
from app.security import hash_password
from app.routers import auth, ingestion, public, merchant, admin, commercial, leads

app = FastAPI(title="UAE PriceCompare API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

@app.on_event("startup")
def startup():
    Base.metadata.create_all(bind=engine)
    # Postgres-only extensions/indexes (skip on sqlite sandbox)
    if engine.dialect.name == "postgresql":
        with engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS pg_trgm"))
            conn.execute(text("CREATE INDEX IF NOT EXISTS ix_products_name_en_trgm ON products USING gin (name_en gin_trgm_ops)"))
            conn.execute(text("CREATE INDEX IF NOT EXISTS ix_products_name_ar_trgm ON products USING gin (name_ar gin_trgm_ops)"))
    db = SessionLocal()
    try:
        admin = db.query(models.User).filter(models.User.email == settings.admin_bootstrap_email.lower()).first()
        if not admin:
            admin = models.User(
                email=settings.admin_bootstrap_email.lower(),
                password_hash=hash_password(settings.admin_bootstrap_password),
                role="admin",
                is_active=True,
            )
            db.add(admin)
            db.commit()
    finally:
        db.close()

@app.get("/api/health")
def health():
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    return {"ok": True, "env": settings.app_env, "db": engine.dialect.name}

app.include_router(auth.router)
app.include_router(ingestion.router)
app.include_router(public.router)
app.include_router(merchant.router)
app.include_router(admin.router)
app.include_router(commercial.router)
app.include_router(leads.router)
