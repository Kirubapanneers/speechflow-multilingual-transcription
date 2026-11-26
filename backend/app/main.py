
import os

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from app.database import Base, engine
from app.models.transcription import Transcription
from app.rate_limiter import limiter

from app.routes.transcription import router as transcription_router
from app.routes.history import router as history_router


app = FastAPI(
    title="SpeechFlow API",
    description="Real-time multilingual speech transcription service",
    version="1.0.0",
)

# Register rate limiter with the application
app.state.limiter = limiter

# Return HTTP 429 when rate limit is exceeded
app.add_exception_handler(
    RateLimitExceeded,
    _rate_limit_exceeded_handler,
)

# Add rate-limiting middleware
app.add_middleware(SlowAPIMiddleware)

# Configure CORS
frontend_url = os.getenv(
    "FRONTEND_URL",
    "http://localhost:5173",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        frontend_url,
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Create database tables
Base.metadata.create_all(bind=engine)

# Register API routes
app.include_router(transcription_router)
app.include_router(history_router)


@app.get("/health")
async def health_check():
    return {"status": "healthy"}
