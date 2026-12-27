import uuid
import shutil
from pathlib import Path
from fastapi import APIRouter, UploadFile, File, HTTPException, BackgroundTasks

from app.config import settings
from app.models.song import (
    SongMetadata,
    SongUploadResponse,
    ProcessingStatus,
)
from app.services.processor import process_song

router = APIRouter()

# In-memory store for demo (replace with database in production)
songs_db: dict[str, SongMetadata] = {}


@router.post("/upload", response_model=SongUploadResponse)
async def upload_song(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
):
    """
    Upload a song file for processing.

    Accepts MP3, WAV, FLAC, and other common audio formats.
    Processing happens in the background.
    """
    # Validate file type
    allowed_extensions = {".mp3", ".wav", ".flac", ".m4a", ".ogg", ".aac"}
    file_ext = Path(file.filename).suffix.lower()

    if file_ext not in allowed_extensions:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type. Allowed: {', '.join(allowed_extensions)}",
        )

    # Generate unique ID
    song_id = str(uuid.uuid4())

    # Save uploaded file
    upload_path = settings.upload_dir / f"{song_id}{file_ext}"
    with open(upload_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    # Create song entry
    song = SongMetadata(
        id=song_id,
        title=Path(file.filename).stem,
        original_filename=file.filename,
        duration=0,  # Will be updated after processing
        sample_rate=settings.sample_rate,
        status=ProcessingStatus.PENDING,
    )
    songs_db[song_id] = song

    # Queue background processing
    background_tasks.add_task(process_song, song_id, upload_path, songs_db)

    return SongUploadResponse(
        id=song_id,
        message="Song uploaded successfully. Processing started.",
        status=ProcessingStatus.PENDING,
    )


@router.get("/{song_id}", response_model=SongMetadata)
async def get_song(song_id: str):
    """Get song metadata and processing status."""
    if song_id not in songs_db:
        raise HTTPException(status_code=404, detail="Song not found")
    return songs_db[song_id]


@router.get("/", response_model=list[SongMetadata])
async def list_songs():
    """List all uploaded songs."""
    return list(songs_db.values())


@router.delete("/{song_id}")
async def delete_song(song_id: str):
    """Delete a song and its processed files."""
    if song_id not in songs_db:
        raise HTTPException(status_code=404, detail="Song not found")

    song = songs_db[song_id]

    # Clean up files
    song_dir = settings.processed_dir / song_id
    if song_dir.exists():
        shutil.rmtree(song_dir)

    # Remove upload
    for ext in [".mp3", ".wav", ".flac", ".m4a", ".ogg", ".aac"]:
        upload_path = settings.upload_dir / f"{song_id}{ext}"
        if upload_path.exists():
            upload_path.unlink()

    del songs_db[song_id]
    return {"message": "Song deleted successfully"}
