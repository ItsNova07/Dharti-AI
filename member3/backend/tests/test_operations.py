import io
import os
import tempfile
import unittest
from unittest.mock import patch
from uuid import uuid4

import httpx
from PIL import Image
from fastapi.testclient import TestClient

import member3

client = TestClient(member3.app)
day = "2026-12-19"


class Operations(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        env = patch.dict(os.environ, MEMBER3_DB=directory.name + "/jobs.db",
                         OPENAI_API_KEY="", MEMBER3_KEY="", SUPABASE_URL="")
        env.start()
        self.addCleanup(env.stop)
        self.row = dict(id=str(uuid4()), job="B1", day=day, minutes=60, machine="T1",
                        collected_paise=34500, diesel_ml=4000)

    def test_retry_and_conflict(self):
        for _ in range(2):
            client.post("/member3/records", json=self.row).raise_for_status()
        for changes in [dict(minutes=70), dict(id=str(uuid4()))]:
            self.assertEqual(client.post("/member3/records", json=self.row | changes).status_code, 409)
        answer = client.post("/member3/ask", json=dict(day=day, text="डीजल")).json()
        self.assertEqual((answer["value"], answer["records"]), (4000, 1))

    @patch("member3.httpx.get")
    @patch("member3.httpx.post")
    def test_supabase(self, post, get):
        os.environ.update(SUPABASE_URL="https://example.invalid",
                          SUPABASE_SERVICE_ROLE_KEY="test", MEMBER3_KEY="test")
        request = httpx.Request("GET", "https://example.invalid")
        post.return_value = httpx.Response(201, request=request)
        get.return_value = httpx.Response(200, request=request, json=[self.row],
                                          headers={"content-range": "0-0/1"})
        self.assertEqual(client.get("/member3/report?day="+day).status_code, 401)
        headers = {"X-Member-Key": "test"}
        client.post("/member3/records", headers=headers, json=self.row).raise_for_status()
        self.assertEqual(post.call_args.kwargs["json"], self.row)
        self.assertEqual(client.get("/member3/report?day="+day, headers=headers).json()["jobs"], 1)

    @patch("member3.openai")
    def test_photo(self, api):
        image = io.BytesIO()
        Image.new("RGB", (32, 32)).save(image, "PNG")
        for kind, content in [("meter", '{"hours":0}'), ("receipt",
            '{"vendor":"A","purchase_date":"bad","litres":5,"total_inr":500}')]:
            api.return_value = {"choices": [{"message": {"content": content}}]}
            response = client.post("/member3/vision/"+kind, files={"photo": image.getvalue()})
            self.assertEqual(response.json()["missing"], [] if kind == "meter" else ["purchase_date"])
        self.assertEqual(client.post("/member3/vision/meter", files={"photo": b"bad"}).status_code, 422)

    @patch("member3.openai")
    def test_agent(self, api):
        point = dict(lat=25, lon=80, equipment="tractor")
        plan = dict(day=day, mode="demo", machines=[dict(point, id=m) for m in ["T1", "T2"]],
                    jobs=[dict(point, id="B1", minutes=30)])
        payload = dict(message="T1 broke down", previous={"B1":"T1"}, now=600, plan=plan)
        tool = {"function": {"name":"recover", "arguments":'{"failed":"T1"}'}}
        api.return_value = {"choices": [{"message": {"tool_calls":[tool]}}]}
        data = client.post("/member3/agent", json=payload).json()
        self.assertEqual(data["scheduled"][0]["machine"], "T2")
        self.assertGreaterEqual(data["scheduled"][0]["start"], 600)
        self.assertFalse(data["notices"][0]["sent"])
        payload["message"] = "T2 failed"
        self.assertEqual(client.post("/member3/agent", json=payload).status_code, 422)

    @patch("member3.openai")
    def test_ai_report(self, api):
        os.environ["OPENAI_API_KEY"] = "test"
        client.post("/member3/records", json=self.row).raise_for_status()
        content = '{"metric":"collected_paise","machine":"T1","hindi":true}'
        api.return_value = {"choices":[{"message":{"content":content}}]}
        response = client.post("/member3/ask", json=dict(day=day, text="T1 की वसूली"))
        self.assertIn("₹345.00", response.json()["answer"])

