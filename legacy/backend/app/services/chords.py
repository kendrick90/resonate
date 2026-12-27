"""
Chord detection from audio.

Extracts chord progressions from audio, useful for guitar learning.

This module provides:
- Placeholder fallback (returns common chord progression)
- librosa-based basic chord estimation (chroma features)
- madmom for high-accuracy chord recognition (requires heavy dependencies)
"""

import logging
from pathlib import Path

from app.models.song import Chord

logger = logging.getLogger(__name__)

# Check available chord detection methods
MADMOM_AVAILABLE = False
LIBROSA_AVAILABLE = False

try:
    import librosa
    LIBROSA_AVAILABLE = True
    logger.info("librosa is available - basic chord estimation enabled")
except ImportError:
    logger.info("librosa not available")

try:
    import madmom
    MADMOM_AVAILABLE = True
    logger.info("madmom is available - high-accuracy chord detection enabled")
except ImportError:
    logger.info("madmom not available")

# Chord templates for librosa-based detection
CHORD_TEMPLATES = {
    'C': [1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0],
    'C#': [0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0],
    'D': [0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0],
    'D#': [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0],
    'E': [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1],
    'F': [1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0],
    'F#': [0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0],
    'G': [0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1],
    'G#': [1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0],
    'A': [0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0],
    'A#': [0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0],
    'B': [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1],
    # Minor chords
    'Cm': [1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
    'C#m': [0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    'Dm': [0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0],
    'D#m': [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0],
    'Em': [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1],
    'Fm': [1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0],
    'F#m': [0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0],
    'Gm': [0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0],
    'G#m': [1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1],
    'Am': [0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0],
    'A#m': [0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0],
    'Bm': [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1],
}

# Key templates for key detection
KEY_PROFILES = {
    'C major': [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    'C# major': [2.88, 6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29],
    'D major': [2.29, 2.88, 6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66],
    'D# major': [3.66, 2.29, 2.88, 6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39],
    'E major': [2.39, 3.66, 2.29, 2.88, 6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19],
    'F major': [5.19, 2.39, 3.66, 2.29, 2.88, 6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52],
    'F# major': [2.52, 5.19, 2.39, 3.66, 2.29, 2.88, 6.35, 2.23, 3.48, 2.33, 4.38, 4.09],
    'G major': [4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88, 6.35, 2.23, 3.48, 2.33, 4.38],
    'G# major': [4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88, 6.35, 2.23, 3.48, 2.33],
    'A major': [2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88, 6.35, 2.23, 3.48],
    'A# major': [3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88, 6.35, 2.23],
    'B major': [2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88, 6.35],
    # Minor keys
    'C minor': [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
    'C# minor': [3.17, 6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34],
    'D minor': [3.34, 3.17, 6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69],
    'D# minor': [2.69, 3.34, 3.17, 6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98],
    'E minor': [3.98, 2.69, 3.34, 3.17, 6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75],
    'F minor': [4.75, 3.98, 2.69, 3.34, 3.17, 6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54],
    'F# minor': [2.54, 4.75, 3.98, 2.69, 3.34, 3.17, 6.33, 2.68, 3.52, 5.38, 2.60, 3.53],
    'G minor': [3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17, 6.33, 2.68, 3.52, 5.38, 2.60],
    'G# minor': [2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17, 6.33, 2.68, 3.52, 5.38],
    'A minor': [5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17, 6.33, 2.68, 3.52],
    'A# minor': [3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17, 6.33, 2.68],
    'B minor': [2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17, 6.33],
}


async def detect_chords(audio_path: Path, duration: float | None = None) -> tuple[list[Chord], str | None, float | None]:
    """
    Detect chords, key, and tempo from audio.

    Uses the best available method:
    1. madmom (highest accuracy)
    2. librosa (basic chroma-based detection)
    3. Placeholder (common chord progression matching song duration)

    Args:
        audio_path: Path to the audio file (preferably instrumental)
        duration: Optional song duration for placeholder generation.
                  If not provided and placeholder is needed, defaults to 180s.

    Returns:
        Tuple of (chords, key, tempo)
    """
    # Default duration for placeholder generation
    placeholder_duration = duration if duration is not None else 180.0

    # Check if file exists and has content
    if not audio_path.exists() or audio_path.stat().st_size == 0:
        logger.warning(f"Audio file is empty or missing: {audio_path}")
        return _get_placeholder_chords(placeholder_duration)

    if MADMOM_AVAILABLE:
        try:
            return await detect_chords_madmom(audio_path)
        except Exception as e:
            logger.error(f"madmom chord detection failed: {e}")
            if LIBROSA_AVAILABLE:
                return await detect_chords_librosa(audio_path)
            return _get_placeholder_chords(placeholder_duration)

    if LIBROSA_AVAILABLE:
        try:
            return await detect_chords_librosa(audio_path)
        except Exception as e:
            logger.error(f"librosa chord detection failed: {e}")
            return _get_placeholder_chords(placeholder_duration)

    return _get_placeholder_chords(placeholder_duration)


def _get_placeholder_chords(duration: float = 180.0) -> tuple[list[Chord], str | None, float | None]:
    """
    Generate realistic placeholder chord progression for development/testing.

    Creates chords that:
    - Span the actual song duration
    - Change every 2-4 seconds (realistic for most songs)
    - Use common chord progressions (I-V-vi-IV, I-IV-V-I, etc.)
    - Vary between different keys and progressions

    Args:
        duration: Song duration in seconds

    Returns:
        Tuple of (chords, key, tempo)
    """
    import random

    logger.info(f"Generating placeholder chord progression for {duration:.1f}s")

    # Common chord progressions in different keys
    # Format: (key, progression as list of (chord, relative_duration_beats))
    progressions = [
        # I-V-vi-IV in C major (pop progression)
        ("C major", [("C", 4), ("G", 4), ("Am", 4), ("F", 4)]),
        # I-IV-V-I in G major (classic rock)
        ("G major", [("G", 4), ("C", 4), ("D", 4), ("G", 4)]),
        # vi-IV-I-V in A minor (emotional pop)
        ("A minor", [("Am", 4), ("F", 4), ("C", 4), ("G", 4)]),
        # I-vi-IV-V in D major (50s doo-wop)
        ("D major", [("D", 4), ("Bm", 4), ("G", 4), ("A", 4)]),
        # i-VII-VI-VII in E minor (rock)
        ("E minor", [("Em", 4), ("D", 4), ("C", 4), ("D", 4)]),
        # I-V-vi-iii-IV in F major (extended pop)
        ("F major", [("F", 2), ("C", 2), ("Dm", 2), ("Am", 2), ("Bb", 4)]),
    ]

    # Use consistent seed for reproducible results
    random.seed(int(duration * 100))

    # Pick a random progression
    key, base_progression = random.choice(progressions)

    # Pick a tempo (common range: 80-140 BPM)
    tempo = random.uniform(90, 130)

    # Calculate seconds per beat
    seconds_per_beat = 60.0 / tempo

    # Generate chords spanning the duration
    chords = []
    current_time = 0.0
    progression_index = 0

    while current_time < duration:
        # Get current chord from progression (cycle through)
        chord_name, beats = base_progression[progression_index % len(base_progression)]

        # Add some variation to chord duration (2-4 beats, occasionally 8)
        variation = random.choice([0, 0, 0, -1, 1, 2])  # Mostly no change
        actual_beats = max(2, beats + variation)

        chord_duration = actual_beats * seconds_per_beat

        # Don't exceed song duration
        if current_time + chord_duration > duration:
            chord_duration = duration - current_time

        if chord_duration >= 0.5:  # Minimum chord duration
            chords.append(Chord(
                name=chord_name,
                time=round(current_time, 3),
                duration=round(chord_duration, 3)
            ))

        current_time += chord_duration
        progression_index += 1

    logger.info(f"Generated {len(chords)} chords in {key} at {tempo:.0f} BPM")
    return chords, key, round(tempo, 1)


async def detect_chords_librosa(audio_path: Path) -> tuple[list[Chord], str | None, float | None]:
    """
    Detect chords using librosa's chroma features.

    This is a basic implementation using chroma feature template matching.
    Not as accurate as dedicated chord recognition models but works without
    heavy ML dependencies.

    Requires: pip install librosa numpy
    """
    import librosa
    import numpy as np

    logger.info(f"Detecting chords with librosa from: {audio_path}")

    # Load audio
    y, sr = librosa.load(str(audio_path), sr=22050)
    duration = librosa.get_duration(y=y, sr=sr)

    # Extract chroma features (pitch class profiles)
    hop_length = 512
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=hop_length)

    # Get tempo
    tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
    tempo = float(tempo) if isinstance(tempo, (int, float, np.number)) else float(tempo[0])

    # Convert chord templates to numpy array
    chord_names = list(CHORD_TEMPLATES.keys())
    templates = np.array([CHORD_TEMPLATES[name] for name in chord_names])

    # Detect key from average chroma
    avg_chroma = np.mean(chroma, axis=1)
    key = _detect_key_from_chroma(avg_chroma)

    # Segment audio into beat-aligned chunks for chord detection
    # Use a sliding window approach
    frames_per_beat = int((60.0 / tempo) * sr / hop_length)
    min_frames = max(frames_per_beat, 10)  # At least ~0.5 seconds

    chords = []
    current_chord = None
    chord_start = 0.0

    # Process in chunks
    chunk_size = min_frames
    for i in range(0, chroma.shape[1] - chunk_size, chunk_size // 2):
        chunk_chroma = np.mean(chroma[:, i:i + chunk_size], axis=1)

        # Normalize
        chunk_norm = np.linalg.norm(chunk_chroma)
        if chunk_norm > 0:
            chunk_chroma = chunk_chroma / chunk_norm

        # Find best matching chord template
        best_score = -1
        best_chord = "N"

        for j, template in enumerate(templates):
            template_norm = template / np.linalg.norm(template)
            score = np.dot(chunk_chroma, template_norm)

            if score > best_score:
                best_score = score
                best_chord = chord_names[j]

        # Only accept if confidence is reasonable
        if best_score < 0.5:
            best_chord = None

        # Track chord changes
        time = librosa.frames_to_time(i, sr=sr, hop_length=hop_length)

        if best_chord != current_chord:
            if current_chord is not None:
                chord_duration = time - chord_start
                if chord_duration >= 0.5:  # Minimum chord duration
                    chords.append(
                        Chord(
                            name=current_chord,
                            time=chord_start,
                            duration=chord_duration
                        )
                    )
            current_chord = best_chord
            chord_start = time

    # Add final chord
    if current_chord is not None:
        chord_duration = duration - chord_start
        if chord_duration >= 0.5:
            chords.append(
                Chord(
                    name=current_chord,
                    time=chord_start,
                    duration=chord_duration
                )
            )

    # If no chords detected, return placeholder
    if not chords:
        logger.warning("No chords detected, using placeholder")
        return _get_placeholder_chords()

    logger.info(f"Detected {len(chords)} chords with librosa. Key: {key}, Tempo: {tempo:.1f}")
    return chords, key, tempo


def _detect_key_from_chroma(chroma: 'np.ndarray') -> str:
    """Detect musical key from average chroma features using Krumhansl-Schmuckler algorithm."""
    import numpy as np

    # Normalize chroma
    chroma_norm = chroma / (np.linalg.norm(chroma) + 1e-6)

    best_key = "C major"
    best_score = -1

    for key_name, profile in KEY_PROFILES.items():
        profile_norm = np.array(profile) / np.linalg.norm(profile)
        score = np.corrcoef(chroma_norm, profile_norm)[0, 1]

        if score > best_score:
            best_score = score
            best_key = key_name

    return best_key


async def detect_chords_madmom(audio_path: Path) -> tuple[list[Chord], str | None, float | None]:
    """
    Detect chords using madmom's CNN-based chord recognition.

    Provides high-accuracy chord detection using pre-trained neural networks.

    Requires: pip install madmom
    """
    import madmom
    from madmom.features.chords import (
        CNNChordFeatureProcessor,
        CRFChordRecognitionProcessor,
    )
    from madmom.features.beats import RNNBeatProcessor, BeatTrackingProcessor
    from madmom.features.key import CNNKeyRecognitionProcessor

    logger.info(f"Detecting chords with madmom from: {audio_path}")

    # Chord detection
    chord_proc = CNNChordFeatureProcessor()
    chord_decode = CRFChordRecognitionProcessor()
    chord_features = chord_proc(str(audio_path))
    chord_sequence = chord_decode(chord_features)

    # Convert to Chord objects
    chords = []
    for start, end, chord_name in chord_sequence:
        if chord_name != "N":  # Skip "no chord"
            chords.append(
                Chord(
                    name=chord_name,
                    time=float(start),
                    duration=float(end - start)
                )
            )

    # Key detection
    try:
        key_proc = CNNKeyRecognitionProcessor()
        key_result = key_proc(str(audio_path))
        key = key_result[0][0] if key_result else None
    except Exception as e:
        logger.warning(f"Key detection failed: {e}")
        key = None

    # Tempo detection
    try:
        beat_proc = RNNBeatProcessor()
        beat_decode = BeatTrackingProcessor(fps=100)
        beats = beat_decode(beat_proc(str(audio_path)))
        if len(beats) > 1:
            # Calculate tempo from beat intervals
            intervals = beats[1:] - beats[:-1]
            median_interval = float(sorted(intervals)[len(intervals) // 2])
            tempo = 60.0 / median_interval
        else:
            tempo = None
    except Exception as e:
        logger.warning(f"Tempo detection failed: {e}")
        tempo = None

    logger.info(f"Detected {len(chords)} chords with madmom. Key: {key}, Tempo: {tempo}")
    return chords, key, tempo
