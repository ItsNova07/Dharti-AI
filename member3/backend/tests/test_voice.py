import os
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient
from intelligence.demo import app
from intelligence.scheduler import IST
from intelligence.voice_agent import Draft


@patch.dict(os.environ, OPENAI_API_KEY="test", GROQ_API_KEY="", DEMO_MODE="false")
class VoiceTests(unittest.TestCase):
    def send(self):
        audio = Path(__file__).parents[1] / "ramesh.mp3"
        return TestClient(app).post("/api/ai/voice-booking",
                                    files={"audio": ("ramesh.mp3", audio.read_bytes(), "audio/mpeg")})

    @patch("intelligence.voice_agent.httpx.Client")
    def test_afternoon(self, provider):
        start = (datetime.now(IST) + timedelta(days=1)).replace(hour=14, minute=30, second=0, microsecond=0)
        draft = Draft(farmer_name="रमेश", village="रामपुर", service="TRACTOR_ROTAVATOR",
                      area_acres=5, requested_start=start)
        post = provider.return_value.__enter__.return_value.post
        post.return_value.raise_for_status.return_value.json.side_effect = [
            {"text": "कल दोपहर ढाई बजे"}, {"choices": [{"message": {"content": draft.model_dump_json()}}]}]
        result = self.send().json()
        self.assertEqual(result["requested_start"], start.isoformat())
        self.assertEqual(result["missing_fields"], ["farmer_id", "field_id"])
        self.assertEqual(post.call_args_list[0].kwargs["data"]["language"], "hi")
        self.assertEqual(post.call_args.kwargs["json"]["response_format"]["type"], "json_schema")

    @patch("intelligence.voice_agent.httpx.Client")
    def test_no_speech(self, provider):
        post = provider.return_value.__enter__.return_value.post
        post.return_value.raise_for_status.return_value.json.return_value = {"text":" "}
        self.assertEqual(self.send().status_code, 422)
        self.assertEqual(post.call_count, 1)

    @patch("intelligence.voice_agent.httpx.Client")
    def test_provider_errors(self, provider):
        post = provider.return_value.__enter__.return_value.post
        for status, expected in [(401,503), (429,429), (500,502)]:
            post.return_value = httpx.Response(status, request=httpx.Request("POST","https://example.org"))
            response = self.send()
            self.assertEqual(response.status_code, expected)
            self.assertIn("transcription", response.json()["detail"])

    def test_missing_key(self):
        os.environ["OPENAI_API_KEY"] = ""
        self.assertEqual(self.send().status_code, 503)
