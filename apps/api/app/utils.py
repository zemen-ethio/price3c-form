from decimal import Decimal, InvalidOperation
import re
import pandas as pd

DANGEROUS_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def clean_cell(value):
    if value is None:
        return None
    if isinstance(value, float) and pd.isna(value):
        return None
    s = str(value).strip()
    if s == "" or s.lower() == "nan":
        return None
    # neutralize spreadsheet formula injection for exports/storage
    if s.startswith(DANGEROUS_PREFIXES):
        s = "'" + s
    return s


def parse_decimal(value) -> Decimal | None:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    s = str(value).replace("AED", "").replace(",", "").strip()
    if s == "" or s.lower() == "nan":
        return None
    try:
        d = Decimal(s)
    except (InvalidOperation, ValueError):
        return None
    return d.quantize(Decimal("0.01"))


def normalize_identifier(value) -> str | None:
    s = clean_cell(value)
    if s is None:
        return None
    s = s.strip()
    # preserve leading zeros; remove only accidental float artifacts like .0
    if re.fullmatch(r"\d+\.0", s):
        s = s[:-2]
    return s


def is_valid_gtin(value: str) -> bool:
    if not value.isdigit() or len(value) not in (8, 12, 13, 14):
        return False
    digits = [int(c) for c in value]
    check = digits[-1]
    body = digits[:-1][::-1]
    total = 0
    for i, d in enumerate(body):
        total += d * (3 if i % 2 == 0 else 1)
    calc = (10 - (total % 10)) % 10
    return calc == check


def normalize_name(s: str | None) -> str:
    if not s:
        return ""
    return re.sub(r"\s+", " ", s).strip().lower()


def looks_sensitive_header(name: str) -> bool:
    n = name.lower()
    bad = ["cost", "margin", "profit", "supplier", "invoice", "purchase"]
    return any(b in n for b in bad)
