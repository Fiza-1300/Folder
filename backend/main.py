import os
import sqlite3
from typing import Literal, Optional

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, StrictBool, StrictFloat, StrictInt

import db

db.init_db()
app = FastAPI(title="DukaanSaathi Backend")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv(
        "ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(db.LedgerError)
def ledger_error(_: Request, error: db.LedgerError):
    return JSONResponse(status_code=400, content={"success": False, "detail": str(error)})


@app.exception_handler(sqlite3.Error)
def database_error(_: Request, error: sqlite3.Error):
    print(f"Database error: {error!r}")
    return JSONResponse(status_code=500,
                        content={"success": False, "detail": "Could not access the database."})


class Credit(BaseModel):
    intent: Literal["ADD_CREDIT"]
    customer_name: str
    item_name: str
    amount: StrictInt | StrictFloat
    payment_status: Literal["PENDING"]
    customer_id: Optional[int] = None
    create_customer: StrictBool = False
    request_id: Optional[str] = None
    phone: Optional[str] = None


class FamilyLink(BaseModel):
    label: str
    customer_ids: list[int]
    confirmed: StrictBool


@app.post("/transactions")
def save_transaction(body: Credit):
    return db.add_credit(**body.model_dump(exclude={"intent", "payment_status"}))


@app.get("/balance")
def balance(customer_name: Optional[str] = None, customer_id: Optional[int] = None):
    return db.get_balance(customer_name, customer_id)


@app.post("/families/link")
def family(body: FamilyLink):
    return db.link_family(body.label, body.customer_ids, body.confirmed)
