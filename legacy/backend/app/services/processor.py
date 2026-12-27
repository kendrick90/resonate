"""
Main processing orchestrator.

Coordinates the audio processing pipeline:
1. Source separation (Demucs)
2. Vocal pitch extraction (CREPE)
3. Lyrics transcription (Whisper)
4. Chord recognition (Madmom)
"""

import asyncio
from pathlib import Path

from app.config import settings
from app.models.song import SongMetadata, ProcessingStatus
from app.services.separation import separate_stems
from app.services.pitch import extract_melody
from app.services.lyrics import transcribe_lyrics
from app.services.chords import detect_chords


async def process_song(
    song_id: str,
    audio_path: Path,
    songs_db: dict[str, SongMetadata],
) -> None:
    """
    Process an uploaded song through the full pipeline.

    This runs as a background task and updates the song metadata
    in the database as processing progresses.
    """
    song = songs_db[song_id]
    song.status = ProcessingStatus.PROCESSING

    # Create output directory for this song
    output_dir = settings.processed_dir / song_id
    output_dir.mkdir(parents=True, exist_ok=True)

    try:
        # Step 1: Source separation
        print(f"[{song_id}] Starting source separation...")
        stems = await separate_stems(audio_path, output_dir)

        song.audio_url = f"/files/{song_id}/original.mp3"
        song.vocals_url = f"/files/{song_id}/vocals.wav"
        song.instrumental_url = f"/files/{song_id}/no_vocals.wav"
        song.drums_url = f"/files/{song_id}/drums.wav"
        song.bass_url = f"/files/{song_id}/bass.wav"
        duration = stems.get("duration", 0)
        song.duration = duration

        # Step 2: Extract melody from vocals
        # Pass duration so placeholder data matches actual song length
        print(f"[{song_id}] Extracting vocal melody...")
        vocals_path = output_dir / "vocals.wav"
        if vocals_path.exists():
            melody_curve = await extract_melody(vocals_path, duration=duration)
            song.melody_curve = melody_curve

        # Step 3: Transcribe lyrics
        # Pass duration so placeholder data matches actual song length
        print(f"[{song_id}] Transcribing lyrics...")
        if vocals_path.exists():
            lyrics = await transcribe_lyrics(vocals_path, duration=duration)
            song.lyrics = lyrics

        # Step 4: Detect chords from instrumental
        # Pass duration so placeholder data matches actual song length
        print(f"[{song_id}] Detecting chords...")
        instrumental_path = output_dir / "no_vocals.wav"
        if instrumental_path.exists():
            chords, key, tempo = await detect_chords(instrumental_path, duration=duration)
            song.chords = chords
            song.key = key
            song.tempo = tempo

        song.status = ProcessingStatus.COMPLETED
        print(f"[{song_id}] Processing complete!")

    except Exception as e:
        print(f"[{song_id}] Processing failed: {e}")
        song.status = ProcessingStatus.FAILED
        raise
