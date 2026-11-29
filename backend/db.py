"""All database and balance logic (standard library only)."""
import os
import sqlite3
from contextlib import contextmanager

DB_PATH = os.getenv("DB_PATH", "dukaan.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS families (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    label TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT,
    family_id INTEGER REFERENCES families(id)
);
CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    item_name TEXT NOT NULL,
    amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
    payment_status TEXT NOT NULL DEFAULT 'PENDING',
    request_id TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
"""


class LedgerError(ValueError):
    pass


@contextmanager
def connect(write=False):
    conn = sqlite3.connect(DB_PATH, timeout=10, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        # IMMEDIATE locks writers, so two retries cannot both insert.
        conn.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        yield conn
        conn.execute("COMMIT")
    except Exception:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()


def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.executescript(SCHEMA)
    conn.close()


def clean(value):
    return " ".join(str(value or "").split())


def label(row):
    text = row["name"]
    if row["phone"]:
        text += f" (phone ...{row['phone'][-4:]})"
    return f"{text} [ID {row['id']}]"


def find_customers(conn, name):
    """'Rahul' matches 'Rahul', 'Rahul Sharma' and 'Rahul Kumar'."""
    wanted = clean(name).casefold()
    rows = conn.execute("SELECT * FROM customers ORDER BY id").fetchall()
    return [r for r in rows
            if r["name"].casefold() == wanted
            or r["name"].casefold().startswith(wanted + " ")]


def customer_by_id(conn, customer_id):
    row = conn.execute("SELECT * FROM customers WHERE id = ?", (customer_id,)).fetchone()
    if row is None:
        raise LedgerError("Customer not found.")
    return row


def balances(conn, customer):
    total = ("SELECT COALESCE(SUM(t.amount_paise), 0) FROM transactions t "
             "JOIN customers c ON c.id = t.customer_id "
             "WHERE t.payment_status = 'PENDING' AND ")
    own = conn.execute(total + "c.id = ?", (customer["id"],)).fetchone()[0]
    family = None
    if customer["family_id"] is not None:
        family = conn.execute(total + "c.family_id = ?", (customer["family_id"],)).fetchone()[0]
    return {
        "customer_id": customer["id"],
        "customer_name": customer["name"],
        "customer_balance_due": rupees(own),
        "family_balance_due": None if family is None else rupees(family),
    }


def rupees(paise):
    return paise // 100 if paise % 100 == 0 else paise / 100


def ambiguous(matches, name):
    return {
        "success": False,
        "needs_clarification": True,
        "reason": "DUPLICATE_NAME",
        "clarification_question":
            f"I found {len(matches)} customers named {name}. Which one do you mean?",
        "matching_customers": [label(r) for r in matches],
        "candidates": [{"customer_id": r["id"], "label": label(r)} for r in matches],
    }


def not_found(name):
    return {
        "success": False,
        "needs_clarification": True,
        "reason": "NEW_CUSTOMER",
        "clarification_question": f"No customer named {name}. Create a new profile?",
    }


def add_credit(customer_name, item_name, amount, customer_id=None,
               create_customer=False, request_id=None, phone=None):
    name, item = clean(customer_name), clean(item_name)
    if not name:
        raise LedgerError("customer_name is required.")
    if not item:
        raise LedgerError("item_name is required.")
    if isinstance(amount, bool) or not isinstance(amount, (int, float)):
        raise LedgerError("amount must be a number.")
    if not 0 < amount <= 10_000_000:
        raise LedgerError("amount must be between 0 and 1,00,00,000.")
    paise = round(amount * 100)
    if paise <= 0:
        raise LedgerError("amount is too small.")

    with connect(write=True) as conn:
        if request_id:
            old = conn.execute("SELECT * FROM transactions WHERE request_id = ?",
                               (request_id,)).fetchone()
            if old:
                customer = customer_by_id(conn, old["customer_id"])
                same = (old["amount_paise"] == paise and old["item_name"] == item
                        and (customer_id in (None, customer["id"])))
                if not same:
                    raise LedgerError("request_id was already used for another transaction.")
                return {"success": True, "transaction_id": f"txn_{old['id']}",
                        **balances(conn, customer)}

        if customer_id is not None:
            customer = customer_by_id(conn, customer_id)
            if customer not in find_customers(conn, name):
                raise LedgerError("customer_id does not match customer_name.")
        elif create_customer:
            new_id = conn.execute("INSERT INTO customers (name, phone) VALUES (?, ?)",
                                  (name, clean(phone) or None)).lastrowid
            customer = customer_by_id(conn, new_id)
        else:
            matches = find_customers(conn, name)
            if not matches:
                return not_found(name)
            if len(matches) > 1:
                return ambiguous(matches, name)
            customer = matches[0]

        txn_id = conn.execute(
            "INSERT INTO transactions (customer_id, item_name, amount_paise, request_id) "
            "VALUES (?, ?, ?, ?)", (customer["id"], item, paise, request_id)).lastrowid
        result = {"success": True, "transaction_id": f"txn_{txn_id}",
                  **balances(conn, customer)}
    return result  # reached only after COMMIT


def get_balance(customer_name=None, customer_id=None):
    name = clean(customer_name)
    with connect() as conn:
        if customer_id is not None:
            return {"success": True, **balances(conn, customer_by_id(conn, customer_id))}
        if not name:
            raise LedgerError("customer_name is required.")
        matches = find_customers(conn, name)
        if not matches:
            return {"success": False, "needs_clarification": True, "reason": "NOT_FOUND",
                    "clarification_question": f"No record found for {name}."}
        if len(matches) > 1:
            return ambiguous(matches, name)
        return {"success": True, **balances(conn, matches[0])}


def link_family(family_label, customer_ids, confirmed):
    ids = sorted(set(customer_ids))
    if confirmed is not True:
        raise LedgerError("The shopkeeper must confirm the family link.")
    if not clean(family_label) or len(ids) < 2:
        raise LedgerError("A label and at least two customers are required.")
    with connect(write=True) as conn:
        for cid in ids:
            if customer_by_id(conn, cid)["family_id"] is not None:
                raise LedgerError(f"Customer {cid} is already in a family.")
        family_id = conn.execute("INSERT INTO families (label) VALUES (?)",
                                 (clean(family_label),)).lastrowid
        for cid in ids:
            conn.execute("UPDATE customers SET family_id = ? WHERE id = ?", (family_id, cid))
    return {"success": True, "family_id": family_id}
