
import os
import re
import tempfile
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from faster_whisper import WhisperModel

app = FastAPI()

# Allow the Vite dev server to call this API from the browser.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Load the speech model once when the service starts.
model = WhisperModel("small", device="cpu", compute_type="int8")

# Hints Whisper toward the words this app expects (names, items, rupees).
INITIAL_PROMPT = (
    "Shop credit ledger. Names like Rahul, Mamta, Aarohi. "
    "Items like jeans, shirt, kurti. Amounts in rupees."
)

NAME_CHARS = r"A-Za-z\u0900-\u097F"
CURRENCY = r"(?:rupees?|rupaye|rupay|rs\.?|रुपये|रुपए)(?![A-Za-z])"
NOT_FILLER = r"(?!(?:rupees?|rupaye|rupay|rs|ki|ka|ke|of|for|on)\b)"


def extract_amount(text):
    """Extract digit amounts; don't guess number words yet."""
    match = re.search(
        r"(?:₹|rs\.?\s*|rupees?\s*|rupaye\s*|rupay\s*|रुपये\s*|रुपए\s*)"
        r"([0-9][0-9,]*)|([0-9][0-9,]*)\s*"
        r"(?:₹|rs\.?|rupees?|rupaye|rupay|रुपये|रुपए)",
        text,
        re.IGNORECASE,
    )

    if match:
        number = match.group(1) or match.group(2)
        return int(number.replace(",", ""))

    # Fallback: accept a digit amount without a currency marker.
    number_match = re.search(r"\b([0-9][0-9,]*)\b", text)
    if number_match:
        return int(number_match.group(1).replace(",", ""))

    return None


def extract_customer(text):
    # Examples: "Rahul took ...", "how much does Rahul owe",
    # "for Mamta", "Mamta ne ...", "Mamta ka balance"
    patterns = [
        rf"\b([{NAME_CHARS}][{NAME_CHARS}'-]*)\s+took\b",
        rf"\bhow much (?:does|is)\s+([{NAME_CHARS}][{NAME_CHARS}'-]*)",
        rf"\bfor\s+([{NAME_CHARS}][{NAME_CHARS}'-]*)",
        rf"\b(?:customer|of)\s+([{NAME_CHARS}][{NAME_CHARS}'-]*)",
        rf"\b([{NAME_CHARS}][{NAME_CHARS}'-]*)\s+(?:ne|ka|ki|ke)\b",
    ]

    for pattern in patterns:
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            name = match.group(1).strip()
            if name.lower() not in {"rupees", "rupee", "rupaye", "rupay"}:
                # Title-case so "rahul" matches the existing "Rahul" record.
                return name.title()

    return None


def extract_item(text):
    # Examples: "took 500 jeans", "500 rupees ki jeans",
    # "500 rupees for jeans", "for Mamta for jeans"
    patterns = [
        rf"[0-9][0-9,]*\s*(?:{CURRENCY})?\s*(?:ki|ka|ke|of|worth of)?\s*"
        rf"{NOT_FILLER}([{NAME_CHARS}][{NAME_CHARS}'-]*)",
        rf"[0-9][0-9,]*\s*{CURRENCY}\s+for\s+"
        rf"{NOT_FILLER}([{NAME_CHARS}][{NAME_CHARS}'-]*)",
        rf"\bfor\s+\w+\s+for\s+([{NAME_CHARS}][{NAME_CHARS}'-]*)",
    ]

    for pattern in patterns:
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            return match.group(1).strip()

    return None


def interpret_transcript(transcript):
    text = transcript.lower()

    add_words = (
        "udhaar li", "udhar li", "credit", "add credit",
        "baki add", "baaki add", "pending add", "took", "loan",
    )
    balance_words = (
        "balance", "kitna baki", "kitna baaki",
        "how much does", "how much is", "check balance",
    )

    # Check add-credit phrases first because they may also contain "baki".
    if any(word in text for word in add_words):
        intent = "ADD_CREDIT"
    elif any(word in text for word in balance_words):
        intent = "GET_BALANCE"
    else:
        return {
            "transcript": transcript,
            "intent": None,
            "needs_clarification": True,
            "clarification_question":
                "Do you want to add credit or check a customer's balance?",
        }

    customer_name = extract_customer(text)

    if intent == "GET_BALANCE":
        result = {
            "transcript": transcript,
            "intent": intent,
            "needs_clarification": customer_name is None,
        }

        if customer_name:
            result["customer_name"] = customer_name
        else:
            result["clarification_question"] = "Which customer's balance should I check?"

        return result

    # ADD_CREDIT
    amount = extract_amount(text)
    item_name = extract_item(text)

    result = {
        "transcript": transcript,
        "intent": intent,
        "payment_status": "PENDING",
        "needs_clarification": (
            customer_name is None or item_name is None or amount is None
        ),
    }

    if customer_name:
        result["customer_name"] = customer_name
    if item_name:
        result["item_name"] = item_name
    if amount is not None:
        result["amount"] = amount

    if result["needs_clarification"]:
        missing = []
        if customer_name is None:
            missing.append("customer name")
        if item_name is None:
            missing.append("item")
        if amount is None:
            missing.append("amount")

        result["clarification_question"] = (
            "Please tell me the " + ", ".join(missing) + "."
        )

    return result


def looks_like_hallucination(transcript):
    """Whisper sometimes loops on silence/noise ("Zong... Zong... Zong...")."""
    words = re.findall(r"\w+", transcript.lower())
    if len(words) < 4:
        return False
    # Mostly one repeated word => almost certainly a hallucination.
    most_common = max(words.count(w) for w in set(words))
    return most_common / len(words) > 0.5


@app.post("/api/voice/interpret")
async def interpret_voice(
    audio: UploadFile = File(...),
    language: str = Form("auto"),
):
    if not audio.filename:
        raise HTTPException(status_code=400, detail="Audio file is required.")

    # "auto" lets Whisper detect the language.
    whisper_language = None if language == "auto" else language

    temp_path = None
    try:
        suffix = Path(audio.filename).suffix or ".webm"
        audio_bytes = await audio.read()

        if len(audio_bytes) < 2000:
            raise HTTPException(
                status_code=422,
                detail="Recording was too short. Please try again.",
            )

        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
            temp_path = temp_file.name
            temp_file.write(audio_bytes)

        segments, _ = model.transcribe(
            temp_path,
            language=whisper_language,
            beam_size=5,
            vad_filter=True,                    # skip silence
            vad_parameters={"min_silence_duration_ms": 500},
            condition_on_previous_text=False,   # avoid repeated-loop output
            initial_prompt=INITIAL_PROMPT,
        )
        transcript = " ".join(
            segment.text.strip()
            for segment in segments
            if segment.no_speech_prob < 0.6
        ).strip()

        if not transcript or looks_like_hallucination(transcript):
            raise HTTPException(
                status_code=422,
                detail="No speech could be recognized. Please try again.",
            )

        return interpret_transcript(transcript)

    except HTTPException:
        raise
    except Exception as error:
        # Log the real cause on the server so it can be debugged.
        print(f"Audio processing failed: {error!r}")
        raise HTTPException(
            status_code=500,
            detail="Audio processing failed. Please try another recording.",
        )
    finally:
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)