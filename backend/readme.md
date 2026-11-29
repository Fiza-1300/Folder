# DukaanSaathi backend

## Run (Windows, inside the backend folder)
    python -m venv venv
    .\venv\Scripts\python.exe -m pip install -r requirements.txt
    .\venv\Scripts\python.exe -m uvicorn main:app --reload --port 5000
API docs: http://127.0.0.1:5000/docs

## Docker
    docker build -t dukaan-backend .
    docker run -p 5000:5000 -v dukaan-data:/data dukaan-backend

## Environment (optional; set in the shell, a .env file is not loaded automatically)
DB_PATH, ALLOWED_ORIGINS (see .env.example). Tables are created on startup.

## API
POST /transactions
    {"intent":"ADD_CREDIT","customer_name":"Mamta","item_name":"Jeans","amount":500,
     "payment_status":"PENDING","create_customer":true,"request_id":"abc-1"}
Success: success, transaction_id, customer_id, customer_name, customer_balance_due, family_balance_due.
Clarification: success=false, reason=NEW_CUSTOMER or DUPLICATE_NAME (with candidates).
Resend with create_customer=true or the chosen customer_id.

GET /balance?customer_name=Mamta  (or ?customer_id=1)

POST /families/link
    {"label":"Family A","customer_ids":[1,2],"confirmed":true}

## Tests
    python -m unittest test_db

## Known limitations
No payments, no login, no demo data. Hindi-script and English spellings of a name do not match.
