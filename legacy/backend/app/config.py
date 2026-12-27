from pathlib import Path
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Application settings."""

    app_name: str = "Resonate API"
    debug: bool = True

    # File storage paths
    upload_dir: Path = Path("uploads")
    processed_dir: Path = Path("processed")

    # Audio processing settings
    sample_rate: int = 44100

    # CORS settings
    cors_origins: list[str] = [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:5173",
    ]

    # Model settings
    whisper_model: str = "base"  # tiny, base, small, medium, large
    demucs_model: str = "htdemucs"  # htdemucs, htdemucs_ft, mdx_extra

    class Config:
        env_file = ".env"


settings = Settings()

# Ensure directories exist
settings.upload_dir.mkdir(parents=True, exist_ok=True)
settings.processed_dir.mkdir(parents=True, exist_ok=True)
