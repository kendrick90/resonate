"""
Source separation using Demucs.

Splits audio into: vocals, drums, bass, other (guitar/keys/etc)

This module provides:
- Placeholder fallback (copies original as instrumental)
- Demucs-based separation when available
"""

import logging
import shutil
from pathlib import Path

logger = logging.getLogger(__name__)

# Check if demucs is available
DEMUCS_AVAILABLE = False
try:
    import demucs.api
    DEMUCS_AVAILABLE = True
    logger.info("Demucs is available - full stem separation enabled")
except ImportError:
    logger.warning("Demucs not available - using fallback (copy original as instrumental)")


def _check_librosa() -> bool:
    """Check if librosa is available for audio duration."""
    try:
        import librosa
        return True
    except ImportError:
        return False


def _check_tinytag() -> bool:
    """Check if tinytag is available for audio metadata."""
    try:
        from tinytag import TinyTag
        return True
    except ImportError:
        return False


def get_audio_duration(audio_path: Path) -> float:
    """
    Get audio duration using available libraries.

    Tries in order:
    1. tinytag (lightweight, fast, no heavy dependencies)
    2. librosa (more accurate, but heavy dependencies)
    3. File size estimation (fallback)

    Args:
        audio_path: Path to the audio file

    Returns:
        Duration in seconds
    """
    # Try tinytag first (lightweight)
    if _check_tinytag():
        try:
            from tinytag import TinyTag
            tag = TinyTag.get(str(audio_path))
            if tag.duration and tag.duration > 0:
                logger.info(f"Got duration from tinytag: {tag.duration:.2f}s")
                return tag.duration
        except Exception as e:
            logger.debug(f"tinytag failed: {e}")

    # Try librosa (more accurate but heavier)
    if _check_librosa():
        try:
            import librosa
            duration = librosa.get_duration(path=str(audio_path))
            logger.info(f"Got duration from librosa: {duration:.2f}s")
            return duration
        except Exception as e:
            logger.debug(f"librosa failed: {e}")

    # Fallback: estimate from file size
    try:
        file_size = audio_path.stat().st_size
        suffix = audio_path.suffix.lower()

        if suffix in [".mp3", ".m4a", ".aac", ".ogg"]:
            # Compressed audio: ~16KB per second at 128kbps
            estimated_duration = file_size / (16 * 1024)
        elif suffix in [".wav", ".flac", ".aiff"]:
            # Uncompressed: ~176KB per second (44.1kHz, 16-bit, stereo)
            estimated_duration = file_size / (176 * 1024)
        else:
            # Generic fallback
            estimated_duration = file_size / (32 * 1024)

        # Clamp to reasonable bounds (10 seconds to 10 minutes)
        estimated_duration = max(10.0, min(600.0, estimated_duration))
        logger.info(f"Estimated duration from file size: {estimated_duration:.2f}s")
        return estimated_duration
    except Exception as e:
        logger.warning(f"Could not estimate duration: {e}")

    # Final fallback
    logger.warning("Using default duration of 180s")
    return 180.0


async def separate_stems(audio_path: Path, output_dir: Path) -> dict:
    """
    Separate audio into individual stems.

    Uses Demucs if available, otherwise falls back to copying
    the original file as instrumental.

    Args:
        audio_path: Path to the input audio file
        output_dir: Directory to save the separated stems

    Returns:
        Dictionary with stem paths and metadata
    """
    if DEMUCS_AVAILABLE:
        try:
            return await separate_stems_demucs(audio_path, output_dir)
        except Exception as e:
            logger.error(f"Demucs separation failed: {e}, falling back to placeholder")
            return await _separate_stems_fallback(audio_path, output_dir)
    else:
        return await _separate_stems_fallback(audio_path, output_dir)


async def _separate_stems_fallback(audio_path: Path, output_dir: Path) -> dict:
    """
    Fallback implementation when Demucs is not available.

    Copies the original audio as instrumental and creates empty placeholders.
    This allows the app to function for development/testing without ML deps.
    """
    logger.info(f"Using fallback separation for: {audio_path}")

    # Copy original as instrumental (no_vocals)
    instrumental_output = output_dir / "no_vocals.wav"
    shutil.copy(audio_path, instrumental_output)

    # Also keep original copy
    original_output = output_dir / "original.mp3"
    shutil.copy(audio_path, original_output)

    # Create empty placeholder files for other stems
    vocals_path = output_dir / "vocals.wav"
    drums_path = output_dir / "drums.wav"
    bass_path = output_dir / "bass.wav"
    other_path = output_dir / "other.wav"

    for path in [vocals_path, drums_path, bass_path, other_path]:
        path.touch()

    # Get actual audio duration from the uploaded file
    duration = get_audio_duration(audio_path)

    return {
        "vocals": vocals_path,
        "instrumental": instrumental_output,
        "drums": drums_path,
        "bass": bass_path,
        "other": other_path,
        "duration": duration,
        "separation_method": "fallback",
    }


async def separate_stems_demucs(audio_path: Path, output_dir: Path) -> dict:
    """
    Full Demucs implementation for stem separation.

    Requires: pip install demucs torch torchaudio

    Uses the htdemucs model for high-quality separation.
    """
    import subprocess
    import librosa

    logger.info(f"Running Demucs separation on: {audio_path}")

    # Get duration first
    duration = librosa.get_duration(path=str(audio_path))

    # Run Demucs via subprocess for better isolation
    result = subprocess.run(
        [
            "python",
            "-m",
            "demucs",
            "--two-stems",
            "vocals",
            "-n",
            "htdemucs",
            "-o",
            str(output_dir),
            str(audio_path),
        ],
        capture_output=True,
        text=True,
    )

    if result.returncode != 0:
        raise RuntimeError(f"Demucs failed: {result.stderr}")

    # Demucs outputs to a subdirectory
    demucs_output = output_dir / "htdemucs" / audio_path.stem

    # Move files to expected locations
    stems = {
        "duration": duration,
        "separation_method": "demucs",
    }

    # Map demucs output names to our expected names
    stem_mapping = {
        "vocals": "vocals",
        "no_vocals": "instrumental",
    }

    for demucs_name, our_name in stem_mapping.items():
        src = demucs_output / f"{demucs_name}.wav"
        dst = output_dir / f"{demucs_name}.wav"
        if src.exists():
            shutil.move(str(src), str(dst))
            stems[our_name] = dst
        else:
            # Create empty placeholder if stem doesn't exist
            dst.touch()
            stems[our_name] = dst

    # Create empty placeholders for stems we didn't extract
    for stem_name in ["drums", "bass", "other"]:
        stem_path = output_dir / f"{stem_name}.wav"
        stem_path.touch()
        stems[stem_name] = stem_path

    # Copy original
    original_output = output_dir / "original.mp3"
    shutil.copy(audio_path, original_output)

    logger.info(f"Demucs separation complete. Duration: {duration:.2f}s")
    return stems


async def separate_stems_demucs_full(audio_path: Path, output_dir: Path) -> dict:
    """
    Full 4-stem Demucs separation (vocals, drums, bass, other).

    This is more intensive but provides all stems for advanced use cases.

    Requires: pip install demucs torch torchaudio
    """
    import subprocess
    import librosa

    logger.info(f"Running full Demucs separation on: {audio_path}")

    duration = librosa.get_duration(path=str(audio_path))

    # Run Demucs without --two-stems for full separation
    result = subprocess.run(
        [
            "python",
            "-m",
            "demucs",
            "-n",
            "htdemucs",
            "-o",
            str(output_dir),
            str(audio_path),
        ],
        capture_output=True,
        text=True,
    )

    if result.returncode != 0:
        raise RuntimeError(f"Demucs failed: {result.stderr}")

    demucs_output = output_dir / "htdemucs" / audio_path.stem

    stems = {
        "duration": duration,
        "separation_method": "demucs_full",
    }

    for stem_name in ["vocals", "drums", "bass", "other"]:
        src = demucs_output / f"{stem_name}.wav"
        dst = output_dir / f"{stem_name}.wav"
        if src.exists():
            shutil.move(str(src), str(dst))
            stems[stem_name] = dst

    # Create instrumental by combining non-vocal stems (would need audio mixing)
    # For now, use 'other' as a proxy or leave empty
    instrumental_path = output_dir / "no_vocals.wav"
    instrumental_path.touch()
    stems["instrumental"] = instrumental_path

    original_output = output_dir / "original.mp3"
    shutil.copy(audio_path, original_output)

    logger.info(f"Full Demucs separation complete. Duration: {duration:.2f}s")
    return stems
