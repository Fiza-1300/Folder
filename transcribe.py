from faster_whisper import WhisperModel
import sys

if len(sys.argv) < 2:
    print("Usage: python transcribe.py <audio-file-path>")
    raise SystemExit(1)

audio_path = sys.argv[1]

# Runs locally on CPU. The first run downloads the model.
model = WhisperModel("small", device="cpu", compute_type="int8")
segments, info = model.transcribe(audio_path, language="en")

transcript = " ".join(segment.text.strip() for segment in segments)

print(f"Detected language: {info.language}")
print(f"Transcript: {transcript}")
print("Please check names and amounts before using this transcript.")