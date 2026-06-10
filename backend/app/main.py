import asyncio
import os
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv

load_dotenv()

from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

from backend.app.api import auth, videos, websockets, violations, fines
from backend.app.api import stats, fine_config, admin

app = FastAPI(title="Intelligent Traffic Violation Detection API", version="1.0.0")

# Rate limiter
limiter = Limiter(key_func=get_remote_address)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# Capture the main event loop at startup for thread-safe coroutine dispatch
_main_loop: asyncio.AbstractEventLoop = None

# Setup CORS for the React frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/auth", tags=["Authentication"])
app.include_router(videos.router, prefix="/videos", tags=["Video Management"])
app.include_router(violations.router, prefix="/violations", tags=["Violations"])
app.include_router(fines.router, prefix="/fines", tags=["Fines"])
app.include_router(websockets.router, prefix="/ws", tags=["Real-time"])
app.include_router(stats.router, prefix="/stats", tags=["Statistics"])
app.include_router(fine_config.router, prefix="/fine-config", tags=["Fine Config"])
app.include_router(admin.router, prefix="/admin", tags=["Admin"])

# Mount screenshots directory to serve images
app.mount("/screenshots", StaticFiles(directory="screenshots"), name="screenshots")


@app.on_event("startup")
async def startup():
    global _main_loop
    _main_loop = asyncio.get_event_loop()


@app.get("/")
def read_root():
    return {"message": "Welcome to the Traffic Violation Detection System API"}
