from pydantic import BaseModel
from enum import Enum


class ProcessingStatus(str, Enum):
    PENDING = "pending"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"


class LyricWord(BaseModel):
    """A single word with timing information."""

    text: str
    start: float  # seconds
    end: float  # seconds


class Chord(BaseModel):
    """A chord at a specific time."""

    name: str  # e.g., "Cmaj", "Am7", "G"
    time: float  # seconds
    duration: float | None = None  # optional duration


class PitchPoint(BaseModel):
    """A point on the melody curve."""

    time: float  # seconds
    frequency: float  # Hz
    confidence: float = 1.0  # 0-1, how confident the detection was


class SongMetadata(BaseModel):
    """Extracted metadata for a song."""

    id: str
    title: str
    original_filename: str
    duration: float  # seconds
    sample_rate: int
    status: ProcessingStatus = ProcessingStatus.PENDING

    # URLs to processed audio files
    audio_url: str | None = None
    vocals_url: str | None = None
    instrumental_url: str | None = None
    drums_url: str | None = None
    bass_url: str | None = None

    # Extracted data
    lyrics: list[LyricWord] = []
    chords: list[Chord] = []
    melody_curve: list[PitchPoint] = []

    # Analysis metadata
    key: str | None = None  # e.g., "C major", "A minor"
    tempo: float | None = None  # BPM


class SongUploadResponse(BaseModel):
    """Response after uploading a song."""

    id: str
    message: str
    status: ProcessingStatus


class SongProcessingUpdate(BaseModel):
    """Status update during processing."""

    id: str
    status: ProcessingStatus
    progress: float  # 0-100
    current_step: str | None = None
