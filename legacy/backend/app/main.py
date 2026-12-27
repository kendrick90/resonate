from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.api import songs, health

app = FastAPI(
    title=settings.app_name,
    description="Audio processing backend for Resonate - karaoke with real-time feedback",
    version="0.1.0",
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount static files for processed audio
app.mount("/files", StaticFiles(directory=str(settings.processed_dir)), name="files")

# Include routers
app.include_router(health.router, tags=["Health"])
app.include_router(songs.router, prefix="/api/songs", tags=["Songs"])


@app.on_event("startup")
async def startup_event():
    """Initialize services on startup."""
    print(f"Starting {settings.app_name}...")
    print(f"Upload directory: {settings.upload_dir.absolute()}")
    print(f"Processed directory: {settings.processed_dir.absolute()}")
