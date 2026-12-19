import os
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
import member3

client = TestClient(member3.app)


@patch.dict(os.environ, MEMBER3_KEY="", SUPABASE_URL="")
class Tests(unittest.TestCase):
    def test_recovery(self):
        result = client.get("/member3/demo").raise_for_status().json()
        self.assertEqual([(x["job"], x["machine"]) for x in result["scheduled"]],
                         [("older", "T2")])
        self.assertEqual(result["deferred"]["wet"], "rain")
        self.assertIn("newer", result["deferred"])

    @patch("member3.openai")
    def test_voice(self, api):
        data = member3.Draft(farmer=None, village=None, equipment="tractor",
                             acres=2, service_date=None, phone=None)
        api.side_effect = [{"text": "दो एकड़ के लिए ट्रैक्टर"},
                           {"choices": [{"message": {"content": data.model_dump_json()}}]}]
        result = client.post("/member3/voice", files={"audio": ("sample.wav", b"sample")})
        self.assertEqual(result.json()["missing"], ["farmer", "village", "service_date", "phone"])

    @patch("member3.request_data")
    def test_route(self, provider):
        provider.side_effect = [{"daily": {"precipitation_probability_max": [10]}},
                                {"durations": [[0, 120], [601, 0]]}]
        point = dict(lat=26, lon=80, equipment="tractor")
        plan = dict(day="2026-12-19", machines=[dict(point, id="T")],
                    jobs=[dict(point, id="J", minutes=30, latest_finish=521)])
        result = client.post("/member3/schedule", json=plan).raise_for_status().json()
        self.assertEqual(result["scheduled"][0]["start"], 491)
        plan["jobs"] *= 2
        self.assertEqual(client.post("/member3/schedule", json=plan).status_code, 422)

