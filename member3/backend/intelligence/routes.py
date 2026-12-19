from fastapi import APIRouter
from .anomalies import alert
from .recovery import recover
from .scheduler import Queue, propose
from .voice_agent import booking

router = APIRouter(prefix="/api", tags=["Member 3"])
router.post("/ai/voice-booking")(booking)
router.post("/scheduling/recover")(recover)
router.post("/ai/fuel-alert")(alert)


@router.post("/scheduling/generate")
def generate(queue: Queue):
    return propose(queue)
