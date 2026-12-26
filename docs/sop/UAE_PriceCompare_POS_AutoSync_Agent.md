# UAE PriceCompare — Automated POS Folder Sync Agent (Option B)

This lightweight background agent solves the **"Low-Tech / Legacy POS"** problem (Tally, Focus, local Windows SQL POS systems). Once installed on a store's back-office PC, it watches a designated folder (e.g., `C:\POS_Export\`) and automatically pushes any new or updated CSV/Excel price list to your **UAE PriceCompare FastAPI Ingestion API**—with zero daily effort from store staff.

---

## 1. Installation & Packaging (For Store PCs)

### Install Dependencies
```bash
pip install watchdog requests
```

### Optional: Compile into a Single Windows `.exe` (No Python Required on Store PC)
You can package this script into a standalone executable using PyInstaller so store IT managers only need to drop one `.exe` and one `config.json` file onto their POS computer:
```bash
pip install pyinstaller
pyinstaller --onefile --noconsole pos_sync_agent.py
```

---

## 2. Merchant Configuration File (`config.json`)

Place this file in the same directory as `pos_sync_agent.py` (or `pos_sync_agent.exe`). Configure the column mapping **once** during onboarding:

```json
{
  "api_endpoint": "https://uaeprices.livemereja.uk/api/v1/merchant/upload-catalog",
  "merchant_id": "AE-SHJ-0042",
  "merchant_name": "Al Madina Hypermarket - Sharjah",
  "branch_id": "BR-SHJ-01",
  "emirate": "Sharjah",
  "vertical": "SUPERMARKET",
  "id_type": "EAN_UPC",
  "watch_folder": "C:\POS_Export",
  "poll_interval_seconds": 30,
  "column_map": {
    "universal_id": "POS_BARCODE",
    "item_name_en": "ITEM_DESC_EN",
    "item_name_ar": "ITEM_DESC_AR",
    "brand": "BRAND_NAME",
    "regular_price_aed": "SELLING_PRICE_AED",
    "promo_price_aed": "OFFER_PRICE"
  }
}
```

---

## 3. Background Sync Agent Script (`pos_sync_agent.py`)

Features built-in **file-lock detection** (waits until the POS finishes writing the spreadsheet), **MD5 hash deduplication** (avoids re-uploading identical files), **automatic retry with backoff**, and **local audit logging**.

```python
import hashlib
import json
import logging
import os
import shutil
import time
from pathlib import Path
import requests
from watchdog.events import FileSystemEventHandler
from watchdog.observers import Observer

# Setup local audit logging for store IT transparency
logging.basicConfig(
    filename="uae_pricecompare_sync.log",
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)

CONFIG_PATH = Path("config.json")
STATE_PATH = Path("sync_state.json")
SUPPORTED_EXTENSIONS = {".csv", ".xlsx", ".xls"}


def load_config() -> dict:
    if not CONFIG_PATH.exists():
        raise FileNotFoundError("Missing config.json in agent directory.")
    with open(CONFIG_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def load_state() -> dict:
    if STATE_PATH.exists():
        with open(STATE_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def save_state(state: dict) -> None:
    with open(STATE_PATH, "w", encoding="utf-8") as f:
        json.dump(state, f, indent=2)


def compute_file_hash(file_path: Path) -> str:
    hasher = hashlib.md5()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            hasher.update(chunk)
    return hasher.hexdigest()


def wait_until_file_ready(file_path: Path, timeout: int = 15) -> bool:
    """Waits until the POS PC finishes writing and unlocks the CSV/Excel file."""
    last_size = -1
    for _ in range(timeout):
        if not file_path.exists():
            return False
        current_size = file_path.stat().st_size
        if current_size > 0 and current_size == last_size:
            try:
                with open(file_path, "rb"):
                    return True
            except PermissionError:
                pass
        last_size = current_size
        time.sleep(1)
    return False


def upload_price_file(file_path: Path, config: dict) -> None:
    if file_path.suffix.lower() not in SUPPORTED_EXTENSIONS:
        return

    if not wait_until_file_ready(file_path):
        logging.warning(f"File locked or disappeared before upload: {file_path.name}")
        return

    file_hash = compute_file_hash(file_path)
    state = load_state()

    if state.get(file_path.name) == file_hash:
        logging.info(f"Skipped unchanged file: {file_path.name}")
        return

    form_data = {
        "merchant_id": config["merchant_id"],
        "merchant_name": config["merchant_name"],
        "branch_id": config["branch_id"],
        "emirate": config["emirate"],
        "vertical": config["vertical"],
        "id_type": config["id_type"],
        "column_map_json": json.dumps(config["column_map"]),
    }

    for attempt in range(1, 4):
        try:
            with open(file_path, "rb") as f:
                files = {"file": (file_path.name, f, "application/octet-stream")}
                response = requests.post(
                    config["api_endpoint"],
                    data=form_data,
                    files=files,
                    timeout=30,
                )

            if response.status_code == 200:
                result = response.json()
                logging.info(
                    f"SUCCESS: Uploaded {file_path.name} -> Published {result.get('items_published')} items."
                )
                state[file_path.name] = file_hash
                save_state(state)

                # Archive processed file cleanly so the watch folder stays tidy
                archive_dir = file_path.parent / "Archived_Synced"
                archive_dir.mkdir(exist_ok=True)
                shutil.move(str(file_path), str(archive_dir / file_path.name))
                return
            else:
                logging.error(f"Attempt {attempt} failed ({response.status_code}): {response.text}")

        except requests.RequestException as exc:
            logging.error(f"Attempt {attempt} network error: {exc}")

        time.sleep(5 * attempt)


class POSFolderHandler(FileSystemEventHandler):
    def __init__(self, config: dict):
        self.config = config

    def on_created(self, event):
        if not event.is_directory:
            upload_price_file(Path(event.src_path), self.config)

    def on_modified(self, event):
        if not event.is_directory:
            upload_price_file(Path(event.src_path), self.config)


def main():
    config = load_config()
    watch_dir = Path(config["watch_folder"])
    watch_dir.mkdir(parents=True, exist_ok=True)

    logging.info(f"UAE PriceCompare Auto-Sync Agent started. Watching: {watch_dir}")
    print(f"[UAE PriceCompare] Watching folder: {watch_dir}")

    # Process any existing files already sitting in the folder at startup
    for existing_file in watch_dir.iterdir():
        if existing_file.is_file():
            upload_price_file(existing_file, config)

    event_handler = POSFolderHandler(config)
    observer = Observer()
    observer.schedule(event_handler, str(watch_dir), recursive=False)
    observer.start()

    try:
        while True:
            time.sleep(config.get("poll_interval_seconds", 30))
    except KeyboardInterrupt:
        observer.stop()
        logging.info("Agent stopped manually.")
    observer.join()


if __name__ == "__main__":
    main()
```

---

## 4. How to Run This in Your Live Demo
1. Start your FastAPI backend (`uvicorn main:app --reload --port 8000`) and point `api_endpoint` in `config.json` to `http://localhost:8000/api/v1/merchant/upload-catalog`.
2. Start `python pos_sync_agent.py` (it creates `C:\POS_Export` automatically).
3. During your meeting with a store owner, drag `sample_uae_supermarket_pos.csv` into `C:\POS_Export`—within seconds, the agent detects the file, uploads it silently, moves it to `Archived_Synced`, and updates your live consumer comparison dashboard.
