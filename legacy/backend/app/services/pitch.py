"""
Pitch detection for melody extraction.

Extracts the fundamental frequency (F0) from vocal audio,
creating the melody curve that users will try to match.

This module provides:
- Placeholder fallback (sine wave pattern for development)
- librosa.pyin() for lightweight pitch detection
- CREPE for high-accuracy pitch detection (requires TensorFlow)
"""

import logging
import math
from pathlib import Path

from app.models.song import PitchPoint

logger = logging.getLogger(__name__)

# Check available pitch detection methods
CREPE_AVAILABLE = False
LIBROSA_AVAILABLE = False

try:
    import librosa
    LIBROSA_AVAILABLE = True
    logger.info("librosa is available - pyin pitch detection enabled")
except ImportError:
    logger.warning("librosa not available")

try:
    import crepe
    CREPE_AVAILABLE = True
    logger.info("CREPE is available - high-accuracy pitch detection enabled")
except ImportError:
    logger.info("CREPE not available - using librosa.pyin or fallback")


async def extract_melody(vocals_path: Path, duration: float | None = None) -> list[PitchPoint]:
    """
    Extract pitch/melody curve from isolated vocals.

    Uses the best available method:
    1. CREPE (highest accuracy, requires TensorFlow)
    2. librosa.pyin (good accuracy, lightweight)
    3. Placeholder (for development/testing)

    Args:
        vocals_path: Path to the isolated vocals audio file
        duration: Optional song duration for placeholder generation.
                  If not provided and placeholder is needed, defaults to 180s.

    Returns:
        List of PitchPoint objects with time, frequency, and confidence
    """
    # Default duration for placeholder generation
    placeholder_duration = duration if duration is not None else 180.0

    # Check if the vocals file has content (not just a placeholder)
    if not vocals_path.exists() or vocals_path.stat().st_size == 0:
        logger.warning(f"Vocals file is empty or missing: {vocals_path}")
        return _generate_placeholder_melody(placeholder_duration)

    if CREPE_AVAILABLE:
        try:
            return await extract_melody_crepe(vocals_path)
        except Exception as e:
            logger.error(f"CREPE extraction failed: {e}")
            if LIBROSA_AVAILABLE:
                return await extract_melody_librosa(vocals_path)
            return _generate_placeholder_melody(placeholder_duration)

    if LIBROSA_AVAILABLE:
        try:
            return await extract_melody_librosa(vocals_path)
        except Exception as e:
            logger.error(f"librosa pyin extraction failed: {e}")
            return _generate_placeholder_melody(placeholder_duration)

    return _generate_placeholder_melody(placeholder_duration)


def _generate_placeholder_melody(duration: float = 180.0) -> list[PitchPoint]:
    """
    Generate realistic placeholder melody curve for development/testing.

    Creates vocal-like patterns with:
    - Phrases (1-4 seconds of singing) followed by gaps (breathing/instrumental)
    - Natural pitch variations within typical vocal range (150-450 Hz)
    - Vibrato-like subtle oscillations
    - Melodic contours (ascending, descending, arch patterns)

    Args:
        duration: Song duration in seconds

    Returns:
        List of PitchPoint objects representing the melody
    """
    import random

    logger.info(f"Generating realistic placeholder melody for {duration:.1f}s")
    melody_curve = []
    step_size = 0.01  # 10ms intervals

    # Vocal range settings (Hz) - typical mixed male/female range
    base_freq_min = 150
    base_freq_max = 450

    # Use consistent seed for reproducible results per duration
    random.seed(int(duration * 100))

    # Generate phrase structure
    # Phrases are continuous vocal sections followed by gaps
    current_time = 0.0
    phrases = []

    while current_time < duration:
        # Phrase duration: 1.5-4 seconds of singing
        phrase_duration = random.uniform(1.5, 4.0)
        # Gap duration: 0.3-2 seconds for breathing/instrumental
        gap_duration = random.uniform(0.3, 2.0)

        phrase_start = current_time
        phrase_end = min(current_time + phrase_duration, duration)

        # Each phrase has a base frequency and melodic contour
        phrase_base_freq = random.uniform(base_freq_min, base_freq_max)
        contour_type = random.choice(["ascending", "descending", "arch", "flat"])

        phrases.append({
            "start": phrase_start,
            "end": phrase_end,
            "base_freq": phrase_base_freq,
            "contour": contour_type,
        })

        current_time = phrase_end + gap_duration

    # Generate pitch points
    num_steps = int(duration / step_size)
    for i in range(num_steps):
        time = i * step_size

        # Find if this time falls within a phrase
        in_phrase = None
        for phrase in phrases:
            if phrase["start"] <= time <= phrase["end"]:
                in_phrase = phrase
                break

        if in_phrase is None:
            # Gap between phrases - no vocal output
            continue

        # Calculate position within phrase (0 to 1)
        phrase_length = in_phrase["end"] - in_phrase["start"]
        if phrase_length > 0:
            phrase_progress = (time - in_phrase["start"]) / phrase_length
        else:
            phrase_progress = 0.5

        # Base frequency with melodic contour
        base = in_phrase["base_freq"]
        contour = in_phrase["contour"]

        if contour == "ascending":
            freq_offset = phrase_progress * 50  # Rise by up to 50 Hz
        elif contour == "descending":
            freq_offset = (1 - phrase_progress) * 50 - 50  # Fall by up to 50 Hz
        elif contour == "arch":
            freq_offset = math.sin(phrase_progress * math.pi) * 40  # Rise then fall
        else:  # flat
            freq_offset = 0

        # Add vibrato (subtle oscillation, 5-7 Hz rate, typical for singing)
        vibrato_rate = 6.0
        vibrato_depth = 5.0  # Hz
        vibrato = math.sin(time * 2 * math.pi * vibrato_rate) * vibrato_depth

        # Add small random variation (natural pitch instability)
        noise = random.gauss(0, 2)

        frequency = base + freq_offset + vibrato + noise
        # Clamp to valid vocal range
        frequency = max(80, min(800, frequency))

        # Confidence: higher in middle of phrase, lower at edges (onset/offset)
        edge_factor = min(phrase_progress, 1 - phrase_progress) * 4
        edge_factor = min(1.0, edge_factor)
        confidence = 0.7 + 0.25 * edge_factor + random.uniform(-0.05, 0.05)
        confidence = max(0.5, min(1.0, confidence))

        melody_curve.append(
            PitchPoint(time=time, frequency=frequency, confidence=confidence)
        )

    logger.info(f"Generated {len(melody_curve)} pitch points across {len(phrases)} phrases")
    return melody_curve


async def extract_melody_librosa(vocals_path: Path) -> list[PitchPoint]:
    """
    Extract melody using librosa's pyin algorithm.

    pyin (Probabilistic YIN) is a lightweight pitch detection algorithm
    that doesn't require TensorFlow or GPU.

    Requires: pip install librosa
    """
    import librosa
    import numpy as np

    logger.info(f"Extracting melody with librosa.pyin from: {vocals_path}")

    # Load audio
    y, sr = librosa.load(str(vocals_path), sr=22050)

    # Run pyin pitch detection
    # fmin/fmax set vocal range (roughly C2 to C6)
    f0, voiced_flag, voiced_probs = librosa.pyin(
        y,
        fmin=librosa.note_to_hz('C2'),  # ~65 Hz
        fmax=librosa.note_to_hz('C6'),  # ~1047 Hz
        sr=sr,
        frame_length=2048,
        hop_length=512,  # ~23ms at 22050 Hz
    )

    # Calculate time for each frame
    times = librosa.times_like(f0, sr=sr, hop_length=512)

    # Convert to PitchPoint objects
    melody_curve = []
    for t, freq, conf in zip(times, f0, voiced_probs):
        # Skip unvoiced frames (NaN frequency)
        if np.isnan(freq):
            continue
        # Only include if confidence is reasonable
        if conf > 0.3:
            melody_curve.append(
                PitchPoint(
                    time=float(t),
                    frequency=float(freq),
                    confidence=float(conf)
                )
            )

    logger.info(f"Extracted {len(melody_curve)} pitch points with librosa.pyin")
    return melody_curve


async def extract_melody_crepe(vocals_path: Path) -> list[PitchPoint]:
    """
    Extract melody using CREPE neural network.

    CREPE provides the highest accuracy pitch detection but requires
    TensorFlow and is more resource-intensive.

    Requires: pip install crepe tensorflow librosa
    """
    import crepe
    import librosa

    logger.info(f"Extracting melody with CREPE from: {vocals_path}")

    # Load audio at 16kHz (CREPE's expected sample rate)
    y, sr = librosa.load(str(vocals_path), sr=16000)

    # Run CREPE
    time, frequency, confidence, _ = crepe.predict(
        y,
        sr,
        viterbi=True,  # Use Viterbi decoding for smoother output
        step_size=10,  # 10ms between predictions
        model_capacity="medium",  # Options: tiny, small, medium, large, full
    )

    # Convert to PitchPoint objects, filtering low confidence
    melody_curve = []
    for t, f, c in zip(time, frequency, confidence):
        if c > 0.5:  # Only include confident predictions
            melody_curve.append(
                PitchPoint(
                    time=float(t),
                    frequency=float(f),
                    confidence=float(c)
                )
            )

    logger.info(f"Extracted {len(melody_curve)} pitch points with CREPE")
    return melody_curve
