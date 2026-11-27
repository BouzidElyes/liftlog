"""LiftLog backend: Flask REST API + SQLite.

Run:  python app.py   (then open http://localhost:5000)
"""
import json
import os
import re
import secrets
import sqlite3
import sys
import time
import urllib.parse
import urllib.request
from functools import wraps

from flask import Flask, abort, g, jsonify, request, send_from_directory
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from werkzeug.security import check_password_hash, generate_password_hash

from seed_foods import FOODS

BASE = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(BASE, "static")
DB_PATH = os.environ.get("LIFTLOG_DB", os.path.join(BASE, "liftlog.db"))
TOKEN_MAX_AGE = 60 * 60 * 24 * 60  # 60 days
OFF_UA = "LiftLog/1.0 (student web project)"

# Each synced entity type lives in its own table with the same shape.
SYNC_TABLES = {
    "profile": "profiles",
    "program": "programs",
    "workout": "workouts",
    "bodyweight": "body_weights",
    "food": "custom_foods",
    "recipe": "recipes",
    "entry": "diary_entries",
    "exercise": "custom_exercises",
}

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = 8 * 1024 * 1024


def _secret_key():
    env = os.environ.get("LIFTLOG_SECRET")
    if env:
        return env
    path = os.path.join(BASE, "secret.key")
    if not os.path.exists(path):
        with open(path, "w") as f:
            f.write(secrets.token_hex(32))
    with open(path) as f:
        return f.read().strip()


serializer = URLSafeTimedSerializer(_secret_key(), salt="liftlog-auth")


# ---------------------------------------------------------------- database
def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH, timeout=10)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    db = sqlite3.connect(DB_PATH)
    db.executescript(
        """
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS users (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            email         TEXT NOT NULL UNIQUE,
            name          TEXT NOT NULL DEFAULT '',
            password_hash TEXT NOT NULL,
            created_at    INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS foods (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            name        TEXT NOT NULL,
            brand       TEXT NOT NULL DEFAULT '',
            kcal        REAL NOT NULL,
            protein     REAL NOT NULL,
            carbs       REAL NOT NULL,
            fat         REAL NOT NULL,
            serving_name TEXT,
            serving_g   REAL,
            barcode     TEXT UNIQUE,
            source      TEXT NOT NULL DEFAULT 'generic'
        );
        CREATE INDEX IF NOT EXISTS foods_name ON foods(name);
        CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
        INSERT OR IGNORE INTO counters VALUES ('seq', 0);
        """
    )
    for table in SYNC_TABLES.values():
        db.executescript(
            f"""
            CREATE TABLE IF NOT EXISTS {table} (
                user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                id         TEXT NOT NULL,
                data       TEXT NOT NULL,
                updated_at INTEGER NOT NULL,
                deleted    INTEGER NOT NULL DEFAULT 0,
                seq        INTEGER NOT NULL,
                PRIMARY KEY (user_id, id)
            );
            CREATE INDEX IF NOT EXISTS {table}_seq ON {table}(user_id, seq);
            """
        )
    if db.execute("SELECT COUNT(*) FROM foods WHERE source='generic'").fetchone()[0] == 0:
        db.executemany(
            "INSERT INTO foods (name, kcal, protein, carbs, fat, serving_name, serving_g, source)"
            " VALUES (?,?,?,?,?,?,?,'generic')",
            [(f[0], f[1], f[2], f[3], f[4], f[5] if len(f) > 5 else None, f[6] if len(f) > 6 else None) for f in FOODS],
        )
    db.commit()
    db.close()


# ---------------------------------------------------------------- helpers
def err(msg, status=400):
    return jsonify({"error": msg}), status


def make_token(user_id):
    return serializer.dumps({"uid": user_id})


def user_json(row):
    return {"id": row["id"], "email": row["email"], "name": row["name"]}


def auth_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return err("Not authenticated", 401)
        try:
            data = serializer.loads(header[7:], max_age=TOKEN_MAX_AGE)
        except (BadSignature, SignatureExpired):
            return err("Session expired, please log in again", 401)
        user = get_db().execute("SELECT * FROM users WHERE id = ?", (data["uid"],)).fetchone()
        if user is None:
            return err("Account not found", 401)
        g.user = user
        return fn(*args, **kwargs)

    return wrapper


EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


# ---------------------------------------------------------------- auth
@app.post("/api/auth/register")
def register():
    body = request.get_json(silent=True) or {}
    email = str(body.get("email", "")).strip().lower()
    password = str(body.get("password", ""))
    name = str(body.get("name", "")).strip()[:60]
    if not EMAIL_RE.match(email):
        return err("Please enter a valid email address")
    if len(password) < 8:
        return err("Password must be at least 8 characters")
    db = get_db()
    if db.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
        return err("An account with this email already exists", 409)
    cur = db.execute(
        "INSERT INTO users (email, name, password_hash, created_at) VALUES (?,?,?,?)",
        (email, name, generate_password_hash(password), int(time.time())),
    )
    db.commit()
    user = db.execute("SELECT * FROM users WHERE id = ?", (cur.lastrowid,)).fetchone()
    return jsonify({"token": make_token(user["id"]), "user": user_json(user)}), 201


@app.post("/api/auth/login")
def login():
    body = request.get_json(silent=True) or {}
    email = str(body.get("email", "")).strip().lower()
    password = str(body.get("password", ""))
    user = get_db().execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if user is None or not check_password_hash(user["password_hash"], password):
        return err("Wrong email or password", 401)
    return jsonify({"token": make_token(user["id"]), "user": user_json(user)})


@app.get("/api/auth/me")
@auth_required
def me():
    return jsonify({"user": user_json(g.user)})


@app.post("/api/auth/password")
@auth_required
def change_password():
    body = request.get_json(silent=True) or {}
    if not check_password_hash(g.user["password_hash"], str(body.get("current", ""))):
        return err("Current password is wrong", 403)
    new = str(body.get("new", ""))
    if len(new) < 8:
        return err("New password must be at least 8 characters")
    db = get_db()
    db.execute("UPDATE users SET password_hash = ? WHERE id = ?", (generate_password_hash(new), g.user["id"]))
    db.commit()
    return jsonify({"ok": True})


@app.patch("/api/auth/me")
@auth_required
def update_me():
    body = request.get_json(silent=True) or {}
    name = str(body.get("name", "")).strip()[:60]
    db = get_db()
    db.execute("UPDATE users SET name = ? WHERE id = ?", (name, g.user["id"]))
    db.commit()
    user = db.execute("SELECT * FROM users WHERE id = ?", (g.user["id"],)).fetchone()
    return jsonify({"user": user_json(user)})


# ---------------------------------------------------------------- sync
@app.post("/api/sync")
@auth_required
def sync():
    """Two-way sync. The client pushes its pending changes and receives every
    change made since its cursor. Conflicts: last write (updated_at) wins."""
    body = request.get_json(silent=True) or {}
    try:
        since = int(body.get("since") or 0)
    except (TypeError, ValueError):
        since = 0
    changes = body.get("changes") or []
    if not isinstance(changes, list) or len(changes) > 5000:
        return err("Invalid changes")
    uid = g.user["id"]
    db = get_db()
    db.execute("BEGIN IMMEDIATE")
    try:
        accepted = []
        for ch in changes:
            if not isinstance(ch, dict):
                continue
            table = SYNC_TABLES.get(ch.get("type"))
            rid = str(ch.get("id", ""))[:64]
            if not table or not rid:
                continue
            updated_at = int(ch.get("updated_at") or 0)
            deleted = 1 if ch.get("deleted") else 0
            data = json.dumps(ch.get("data") or {}, separators=(",", ":"))
            row = db.execute(f"SELECT updated_at FROM {table} WHERE user_id=? AND id=?", (uid, rid)).fetchone()
            accepted.append(rid)
            if row is not None and row["updated_at"] >= updated_at:
                continue  # server already has a newer (or same) version
            db.execute("UPDATE counters SET value = value + 1 WHERE name='seq'")
            seq = db.execute("SELECT value FROM counters WHERE name='seq'").fetchone()[0]
            db.execute(
                f"INSERT INTO {table} (user_id, id, data, updated_at, deleted, seq) VALUES (?,?,?,?,?,?)"
                " ON CONFLICT(user_id, id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at,"
                " deleted=excluded.deleted, seq=excluded.seq",
                (uid, rid, data, updated_at, deleted, seq),
            )
        out = []
        for type_, table in SYNC_TABLES.items():
            for r in db.execute(f"SELECT * FROM {table} WHERE user_id=? AND seq>? ", (uid, since)):
                out.append({
                    "type": type_, "id": r["id"], "data": json.loads(r["data"]),
                    "updated_at": r["updated_at"], "deleted": r["deleted"],
                })
        cursor = db.execute("SELECT value FROM counters WHERE name='seq'").fetchone()[0]
        db.commit()
    except Exception:
        db.rollback()
        raise
    return jsonify({"accepted": accepted, "changes": out, "cursor": cursor})


# ---------------------------------------------------------------- foods
def food_json(r):
    return {
        "id": "db:" + str(r["id"]), "name": r["name"], "brand": r["brand"],
        "kcal": r["kcal"], "p": r["protein"], "c": r["carbs"], "f": r["fat"],
        "serving": {"name": r["serving_name"], "g": r["serving_g"]} if r["serving_g"] else None,
        "barcode": r["barcode"], "source": r["source"],
    }


@app.get("/api/foods")
@auth_required
def all_foods():
    """Whole shared food table, downloaded by the client for instant offline search."""
    rows = get_db().execute("SELECT * FROM foods ORDER BY source='generic' DESC, name LIMIT 30000").fetchall()
    return jsonify({"foods": [food_json(r) for r in rows]})


def _off_get(url):
    req = urllib.request.Request(url, headers={"User-Agent": OFF_UA})
    with urllib.request.urlopen(req, timeout=12) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _num(v):
    try:
        return round(float(v), 1)
    except (TypeError, ValueError):
        return None


def _off_product_to_row(p, code=None):
    n = p.get("nutriments") or {}
    kcal = _num(n.get("energy-kcal_100g"))
    if kcal is None and _num(n.get("energy_100g")) is not None:
        kcal = round(_num(n.get("energy_100g")) / 4.184, 1)
    name = (p.get("product_name") or "").strip()
    if not name or kcal is None:
        return None
    serving_g = _num(p.get("serving_quantity"))
    brands = p.get("brands") or ""
    brand = brands[0] if isinstance(brands, list) and brands else str(brands).split(",")[0]
    return {
        "name": name[:120],
        "brand": brand.strip()[:60],
        "kcal": kcal,
        "protein": _num(n.get("proteins_100g")) or 0,
        "carbs": _num(n.get("carbohydrates_100g")) or 0,
        "fat": _num(n.get("fat_100g")) or 0,
        "serving_name": (p.get("serving_size") or "1 serving")[:40] if serving_g else None,
        "serving_g": serving_g,
        "barcode": str(code or p.get("code") or "") or None,
    }


def _cache_off(row):
    """Store an Open Food Facts product in our own table so the DB grows over time."""
    db = get_db()
    if row["barcode"]:
        existing = db.execute("SELECT * FROM foods WHERE barcode = ?", (row["barcode"],)).fetchone()
        if existing:
            return existing
    cur = db.execute(
        "INSERT INTO foods (name, brand, kcal, protein, carbs, fat, serving_name, serving_g, barcode, source)"
        " VALUES (:name,:brand,:kcal,:protein,:carbs,:fat,:serving_name,:serving_g,:barcode,'openfoodfacts')",
        row,
    )
    db.commit()
    return db.execute("SELECT * FROM foods WHERE id = ?", (cur.lastrowid,)).fetchone()


@app.get("/api/foods/online")
@auth_required
def search_online():
    q = request.args.get("q", "").strip()
    if len(q) < 2:
        return jsonify({"foods": []})
    fields = "code,product_name,brands,nutriments,serving_quantity,serving_size"
    try:  # fast search service first, classic search as a fallback
        data = _off_get("https://search.openfoodfacts.org/search?" + urllib.parse.urlencode(
            {"q": q, "page_size": 25, "fields": fields}))
        products = data.get("hits", [])
    except Exception:
        try:
            data = _off_get("https://world.openfoodfacts.org/cgi/search.pl?" + urllib.parse.urlencode({
                "search_terms": q, "search_simple": 1, "action": "process", "json": 1,
                "page_size": 25, "fields": fields}))
            products = data.get("products", [])
        except Exception:
            return err("Online food database is unreachable right now", 502)
    out = []
    for p in products:
        row = _off_product_to_row(p)
        if row:
            out.append(food_json(_cache_off(row)))
    return jsonify({"foods": out})


@app.get("/api/foods/barcode/<code>")
@auth_required
def barcode(code):
    if not re.fullmatch(r"\d{6,14}", code):
        return err("Invalid barcode")
    db = get_db()
    row = db.execute("SELECT * FROM foods WHERE barcode = ?", (code,)).fetchone()
    if row:
        return jsonify({"food": food_json(row)})
    try:
        data = _off_get(
            f"https://world.openfoodfacts.org/api/v2/product/{code}.json"
            "?fields=code,product_name,brands,nutriments,serving_quantity,serving_size"
        )
    except Exception:
        return err("Online food database is unreachable right now", 502)
    if data.get("status") != 1:
        return err("Product not found", 404)
    parsed = _off_product_to_row(data.get("product") or {}, code)
    if not parsed:
        return err("Product found but it has no nutrition data", 404)
    return jsonify({"food": food_json(_cache_off(parsed))})


# ---------------------------------------------------------------- static / PWA
@app.get("/")
def index():
    resp = send_from_directory(STATIC, "index.html")
    resp.headers["Cache-Control"] = "no-cache"
    return resp


@app.get("/sw.js")
def service_worker():
    resp = send_from_directory(STATIC, "sw.js", mimetype="application/javascript")
    resp.headers["Cache-Control"] = "no-cache"
    resp.headers["Service-Worker-Allowed"] = "/"
    return resp


@app.get("/manifest.webmanifest")
def manifest():
    return send_from_directory(STATIC, "manifest.webmanifest", mimetype="application/manifest+json")


@app.get("/<path:path>")
def static_files(path):
    if path.startswith("api/"):
        abort(404)
    full = os.path.join(STATIC, path)
    if os.path.isfile(full):
        resp = send_from_directory(STATIC, path)
        resp.headers["Cache-Control"] = "no-cache"
        return resp
    return index()


@app.errorhandler(404)
def not_found(_e):
    if request.path.startswith("/api/"):
        return err("Not found", 404)
    return index()


init_db()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    host = "0.0.0.0" if "--lan" in sys.argv else "127.0.0.1"
    print(f"LiftLog running on http://localhost:{port}")
    app.run(host=host, port=port, threaded=True)
