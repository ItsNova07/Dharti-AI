"""Run one real Hindi transcription and extraction against the local FastAPI route."""
import argparse
import os
from datetime import datetime, timedelta
from getpass import getpass
from pathlib import Path

from dotenv import load_dotenv
from fastapi.testclient import TestClient

from intelligence.scheduler import IST


def main():
    root = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser()
    parser.add_argument("--env", type=Path, default=root / ".env")
    parser.add_argument("--prompt", action="store_true", help="Enter an OpenAI key privately")
    args = parser.parse_args()
    load_dotenv(args.env)
    if args.prompt:
        os.environ["OPENAI_API_KEY"] = getpass("OpenAI key (hidden): ").strip()
        os.environ["GROQ_API_KEY"] = ""
    os.environ["DEMO_MODE"] = "false"
    from intelligence.demo import app

    tomorrow = datetime.now(IST).date() + timedelta(days=1)
    audio = (root / "ramesh.mp3").read_bytes()
    with TestClient(app) as client:
        response = client.post("/api/ai/voice-booking",
                               files={"audio": ("ramesh.mp3", audio, "audio/mpeg")})
    if response.status_code != 200:
        raise SystemExit(f"HTTP {response.status_code}: {response.json().get('detail')}")
    draft = response.json()
    print(draft)
    checks = {
        "real provider": draft["source"] in ("openai", "groq"),
        "speech": bool(draft["transcript"].strip()),
        "farmer": any(name in (draft["farmer_name"] or "").casefold() for name in ("रमेश", "ramesh")),
        "village": (draft["village"] or "").casefold().replace(" ", "") in ("रामपुर", "rampur"),
        "service": draft["service"] == "TRACTOR_ROTAVATOR",
        "area": draft["area_acres"] == 5,
        "time": draft["requested_start"] == f"{tomorrow}T09:00:00+05:30",
        "staff review": draft["status"] == "PENDING_VERIFICATION",
        "unverified IDs": set(draft["missing_fields"]) == {"farmer_id", "field_id"},
    }
    failed = [name for name, ok in checks.items() if not ok]
    if failed:
        raise SystemExit("Review failed checks: " + ", ".join(failed))
    print("PASS: live Hindi voice booking matched all nine checks.")


if __name__ == "__main__":
    main()
