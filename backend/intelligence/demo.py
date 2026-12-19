from dotenv import load_dotenv
from fastapi import FastAPI
from data.seed import fixture
from .routes import router

load_dotenv()
app = FastAPI(title="Dharti AI · Member 3 rehearsal")
app.include_router(router)
app.get("/fixture")(fixture)
