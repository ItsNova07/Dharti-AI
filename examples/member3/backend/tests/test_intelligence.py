import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from intelligence.demo import app

client = TestClient(app)


class Contract(unittest.TestCase):
    def setUp(self):
        self.queue = client.get("/fixture").json()["queue"]

    def generate(self):
        return client.post("/api/scheduling/generate", json=self.queue).raise_for_status().json()

    @patch.dict(os.environ, DEMO_MODE="true")
    def test_fixture(self):
        draft = client.post("/api/ai/voice-booking").raise_for_status().json()
        self.assertEqual(draft["source"], "fixture")
        self.assertEqual(draft["requested_start"], self.queue["jobs"][0]["requested_start"])
        self.assertEqual(draft["status"], "PENDING_VERIFICATION")

    def test_shared_resources(self):
        for resource in ("operator_id", "attachment_id", "machine_id"):
            crew, other = self.queue["crews"]
            other["attachment_id"] = "R2"
            other[resource] = crew[resource]
            first, second = self.generate()["proposals"]
            self.assertEqual(first["booking_id"], "B001")
            self.assertGreaterEqual(second["departure"], first["end"])
            self.queue = client.get("/fixture").json()["queue"]

    def test_recover(self):
        first, second = self.generate()["proposals"]
        self.queue["jobs"].pop(0)
        self.queue.update(as_of=first["end"], failed_machine_id=second["machine_id"])
        result = client.post("/api/scheduling/recover", json=self.queue).raise_for_status().json()
        replacement, = result["proposals"]
        self.assertEqual(replacement["machine_id"], "T2")
        self.assertGreaterEqual(replacement["departure"], first["end"])

    def test_block(self):
        self.queue["reservations"] = [dict(resource_id="R1", start=self.queue["as_of"],
                                           end=self.queue["crews"][0]["end"])]
        self.assertEqual(len(self.generate()["deferred"]), 2)

    def test_crop_exception(self):
        self.queue["jobs"][1].update(crop_deadline=self.queue["crews"][0]["end"],
                                     deadline_reason="Harvest cutoff")
        self.assertEqual(self.generate()["proposals"][0]["booking_id"], "B002")

    def test_unverified(self):
        self.queue["jobs"][0]["status"] = "PENDING_VERIFICATION"
        self.assertEqual(client.post("/api/scheduling/generate", json=self.queue).status_code, 422)

    def test_fuel(self):
        request = dict(hours=2, litres=15, history=[5]*5)
        self.assertTrue(client.post("/api/ai/fuel-alert", json=request).json()["review"])

    @patch("intelligence.voice_agent.httpx.Client")
    def test_voice(self, provider):
        post = provider.return_value.__enter__.return_value.post
        content = '{"farmer_name":"Ramesh","village":"Rampur","service":"TRACTOR_ROTAVATOR","area_acres":5,"requested_start":null}'
        post.return_value.raise_for_status.return_value.json.side_effect = [
            {"text":"रमेश"}, {"choices":[{"message":{"content":content}}]}]
        with patch.dict(os.environ, GROQ_API_KEY="", OPENAI_API_KEY="test"):
            result = client.post("/api/ai/voice-booking", files={"audio":("a.wav", b"sample")})
        self.assertEqual(result.json()["missing_fields"], ["requested_start","farmer_id","field_id"])
