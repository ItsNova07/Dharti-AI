from datetime import datetime, timedelta
from zoneinfo import ZoneInfo


def fixture():
    day = datetime.now(ZoneInfo("Asia/Kolkata")).replace(hour=8, minute=0, second=0, microsecond=0) + timedelta(days=1)
    service = "TRACTOR_ROTAVATOR"
    crews = [dict(machine_id=f"T{i}", operator_id=f"O{i}", attachment_id="R1",
                  start=day, end=day + timedelta(hours=10), service=service) for i in (1, 2)]
    jobs = [dict(booking_id=f"B00{i}", created_at=day - timedelta(days=3-i),
                 requested_start=day + timedelta(hours=1), status="QUEUED",
                 service=service, minutes=240, travel_minutes={"T1":15, "T2":30}) for i in (1, 2)]
    draft = dict(farmer_id="F001", field_id="FL001", village="Rampur", service=service,
                 area_acres=5, requested_start=jobs[0]["requested_start"], status="PENDING_VERIFICATION",
                 missing_fields=[], source="fixture", farmer_name="Ramesh",
                 transcript="मैं रमेश, रामपुर से। कल सुबह नौ बजे पाँच एकड़ के लिए ट्रैक्टर और रोटावेटर चाहिए।")
    return dict(draft=draft, queue=dict(as_of=day, crews=crews, jobs=jobs),
                machines=["T1","T2"], operators=["O1","O2"], attachments=["R1"])


if __name__ == "__main__":
    import json
    print(json.dumps(fixture(), default=lambda value: value.isoformat(), ensure_ascii=False, indent=2))
