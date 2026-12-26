import uuid
from datetime import datetime, timezone
from decimal import Decimal
from sqlalchemy import (
    String, Boolean, DateTime, ForeignKey, Integer, Numeric, Text, UniqueConstraint, Index, JSON
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db import Base


def utcnow():
    return datetime.now(timezone.utc)


def uid() -> str:
    return str(uuid.uuid4())


class Merchant(Base):
    __tablename__ = "merchants"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(255))
    trade_license_no: Mapped[str | None] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(String(30), default="pending")  # pending/approved/rejected/suspended
    contact_email: Mapped[str | None] = mapped_column(String(255))
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    branches = relationship("Branch", back_populates="merchant")
    users = relationship("MerchantUser", back_populates="merchant")


class Branch(Base):
    __tablename__ = "merchant_branches"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    merchant_id: Mapped[str] = mapped_column(ForeignKey("merchants.id"), index=True)
    name: Mapped[str] = mapped_column(String(255))
    emirate: Mapped[str] = mapped_column(String(50), index=True)
    area: Mapped[str | None] = mapped_column(String(120))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    merchant = relationship("Merchant", back_populates="branches")
    __table_args__ = (UniqueConstraint("merchant_id", "name", name="uq_branch_merchant_name"),)


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(30))  # admin/merchant
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    totp_secret: Mapped[str | None] = mapped_column(String(64))
    totp_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class MerchantUser(Base):
    __tablename__ = "merchant_users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    merchant_id: Mapped[str] = mapped_column(ForeignKey("merchants.id"), index=True)
    role: Mapped[str] = mapped_column(String(30), default="merchant_admin")
    __table_args__ = (UniqueConstraint("user_id", "merchant_id", name="uq_merchant_user"),)
    merchant = relationship("Merchant", back_populates="users")
    user = relationship("User")


class Product(Base):
    __tablename__ = "products"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    vertical: Mapped[str] = mapped_column(String(50), index=True)
    brand: Mapped[str | None] = mapped_column(String(120), index=True)
    name_en: Mapped[str] = mapped_column(String(255))
    name_ar: Mapped[str | None] = mapped_column(String(255))
    category: Mapped[str | None] = mapped_column(String(100))
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    identifiers = relationship("ProductIdentifier", back_populates="product")


class ProductIdentifier(Base):
    __tablename__ = "product_identifiers"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id"), index=True)
    id_type: Mapped[str] = mapped_column(String(30), index=True)  # GTIN/OEM_PART_NO/BRAND_MODEL_SKU/MERCHANT_SKU/SERVICE_CODE
    value_text: Mapped[str] = mapped_column(String(120), index=True)
    brand_scope: Mapped[str | None] = mapped_column(String(120), index=True)
    merchant_scope: Mapped[str | None] = mapped_column(String(36), index=True)
    check_digit_valid: Mapped[bool | None] = mapped_column(Boolean)
    product = relationship("Product", back_populates="identifiers")
    __table_args__ = (
        Index("ix_identifier_lookup", "id_type", "value_text"),
    )


class Offer(Base):
    __tablename__ = "offers"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    merchant_id: Mapped[str] = mapped_column(ForeignKey("merchants.id"), index=True)
    branch_id: Mapped[str] = mapped_column(ForeignKey("merchant_branches.id"), index=True)
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id"), index=True)
    merchant_sku: Mapped[str | None] = mapped_column(String(120))
    display_name_en: Mapped[str] = mapped_column(String(255))
    display_name_ar: Mapped[str | None] = mapped_column(String(255))
    regular_price_aed: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    promo_price_aed: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    vat_included: Mapped[bool] = mapped_column(Boolean, default=True)
    in_stock: Mapped[bool] = mapped_column(Boolean, default=True)
    source: Mapped[str] = mapped_column(String(30), default="portal_upload")
    last_verified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    merchant = relationship("Merchant")
    branch = relationship("Branch")
    product = relationship("Product")
    __table_args__ = (UniqueConstraint("branch_id", "product_id", name="uq_offer_branch_product"),)


class PriceHistory(Base):
    __tablename__ = "price_history"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    offer_id: Mapped[str] = mapped_column(ForeignKey("offers.id"), index=True)
    branch_id: Mapped[str] = mapped_column(String(36), index=True)
    product_id: Mapped[str] = mapped_column(String(36), index=True)
    regular_price_aed: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    promo_price_aed: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    effective_price_aed: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    source: Mapped[str] = mapped_column(String(30))
    ingestion_run_id: Mapped[str | None] = mapped_column(String(36), index=True)
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class IngestionRun(Base):
    __tablename__ = "ingestion_runs"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    merchant_id: Mapped[str] = mapped_column(ForeignKey("merchants.id"), index=True)
    branch_id: Mapped[str] = mapped_column(ForeignKey("merchant_branches.id"), index=True)
    source: Mapped[str] = mapped_column(String(30))  # portal_upload/rest_push/agent
    status: Mapped[str] = mapped_column(String(30), default="pending")
    filename: Mapped[str | None] = mapped_column(String(255))
    file_hash: Mapped[str | None] = mapped_column(String(64), index=True)
    rows_total: Mapped[int] = mapped_column(Integer, default=0)
    rows_published: Mapped[int] = mapped_column(Integer, default=0)
    rows_skipped: Mapped[int] = mapped_column(Integer, default=0)
    warnings: Mapped[dict | None] = mapped_column(JSON)
    errors: Mapped[dict | None] = mapped_column(JSON)
    is_full_upload: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class StagingRow(Base):
    __tablename__ = "staging_rows"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    ingestion_run_id: Mapped[str] = mapped_column(ForeignKey("ingestion_runs.id"), index=True)
    row_num: Mapped[int] = mapped_column(Integer)
    raw_json: Mapped[dict | None] = mapped_column(JSON)
    normalized_json: Mapped[dict | None] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(30), default="staged")
    error: Mapped[str | None] = mapped_column(Text)


class ColumnMap(Base):
    __tablename__ = "column_maps"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    merchant_id: Mapped[str] = mapped_column(ForeignKey("merchants.id"), index=True)
    branch_id: Mapped[str | None] = mapped_column(ForeignKey("merchant_branches.id"), index=True)
    vertical: Mapped[str] = mapped_column(String(50))
    mapping_json: Mapped[dict] = mapped_column(JSON)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
    __table_args__ = (UniqueConstraint("merchant_id", "branch_id", "vertical", name="uq_column_map_scope"),)


class MatchReview(Base):
    __tablename__ = "match_reviews"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    merchant_id: Mapped[str] = mapped_column(ForeignKey("merchants.id"), index=True)
    branch_id: Mapped[str] = mapped_column(ForeignKey("merchant_branches.id"), index=True)
    offer_id: Mapped[str | None] = mapped_column(ForeignKey("offers.id"), index=True)
    candidate_product_id: Mapped[str | None] = mapped_column(String(36))
    confidence: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    reason: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(30), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ApiKey(Base):
    __tablename__ = "api_keys"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    owner_type: Mapped[str] = mapped_column(String(30))  # merchant_ingest/external_data
    merchant_id: Mapped[str | None] = mapped_column(ForeignKey("merchants.id"), index=True)
    branch_id: Mapped[str | None] = mapped_column(ForeignKey("merchant_branches.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    prefix: Mapped[str] = mapped_column(String(16), index=True)
    key_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    plan_code: Mapped[str | None] = mapped_column(String(50))
    monthly_quota: Mapped[int | None] = mapped_column(Integer)
    rate_limit_per_min: Mapped[int | None] = mapped_column(Integer)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ApiUsage(Base):
    __tablename__ = "api_usage"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    api_key_id: Mapped[str] = mapped_column(ForeignKey("api_keys.id"), index=True)
    month_bucket: Mapped[str] = mapped_column(String(6), index=True)
    count: Mapped[int] = mapped_column(Integer, default=0)
    __table_args__ = (UniqueConstraint("api_key_id", "month_bucket", name="uq_api_usage_month"),)


class WalletLedger(Base):
    __tablename__ = "wallet_ledger"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    merchant_id: Mapped[str] = mapped_column(ForeignKey("merchants.id"), index=True)
    type: Mapped[str] = mapped_column(String(30))  # topup/debit/refund/adjustment
    amount_aed: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    balance_after: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    ref_type: Mapped[str | None] = mapped_column(String(50))
    ref_id: Mapped[str | None] = mapped_column(String(64))
    idempotency_key: Mapped[str | None] = mapped_column(String(128), unique=True)
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Lead(Base):
    __tablename__ = "leads"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    merchant_id: Mapped[str] = mapped_column(ForeignKey("merchants.id"), index=True)
    branch_id: Mapped[str] = mapped_column(ForeignKey("merchant_branches.id"), index=True)
    offer_id: Mapped[str] = mapped_column(ForeignKey("offers.id"), index=True)
    channel: Mapped[str] = mapped_column(String(30), default="whatsapp")
    cpl_aed: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    status: Mapped[str] = mapped_column(String(30))  # billed/deduped/rejected
    visitor_hash: Mapped[str] = mapped_column(String(64), index=True)
    dedup_key: Mapped[str] = mapped_column(String(128), unique=True)
    ledger_id: Mapped[str | None] = mapped_column(String(36))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    actor_user_id: Mapped[str | None] = mapped_column(String(36), index=True)
    actor_type: Mapped[str] = mapped_column(String(30))
    action: Mapped[str] = mapped_column(String(100), index=True)
    entity_type: Mapped[str] = mapped_column(String(60), index=True)
    entity_id: Mapped[str | None] = mapped_column(String(64), index=True)
    before_json: Mapped[dict | None] = mapped_column(JSON)
    after_json: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class Alert(Base):
    __tablename__ = "alerts"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    email: Mapped[str] = mapped_column(String(255), index=True)
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id"), index=True)
    emirate: Mapped[str | None] = mapped_column(String(50))
    target_price_aed: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
