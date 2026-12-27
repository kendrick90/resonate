"""
Lyrics transcription from vocal audio.

Extracts lyrics with word-level timing from vocal audio.

This module provides:
- Placeholder fallback (indicates lyrics unavailable)
- speech_recognition with Google Web Speech API (lightweight, requires internet)
- Whisper with timestamps (highest accuracy, requires heavy ML dependencies)
"""

import logging
from pathlib import Path

from app.models.song import LyricWord

logger = logging.getLogger(__name__)

# Check available transcription methods
WHISPER_AVAILABLE = False
SPEECH_RECOGNITION_AVAILABLE = False

try:
    import speech_recognition as sr
    SPEECH_RECOGNITION_AVAILABLE = True
    logger.info("speech_recognition is available - basic transcription enabled")
except ImportError:
    logger.info("speech_recognition not available")

try:
    import whisper_timestamped
    WHISPER_AVAILABLE = True
    logger.info("whisper_timestamped is available - high-accuracy transcription enabled")
except ImportError:
    logger.info("whisper_timestamped not available")


async def transcribe_lyrics(vocals_path: Path, duration: float | None = None) -> list[LyricWord]:
    """
    Transcribe lyrics from isolated vocals with word-level timestamps.

    Uses the best available method:
    1. Whisper (highest accuracy, word-level timing)
    2. speech_recognition (basic, segment-level timing)
    3. Placeholder (generates lyrics across the song duration)

    Args:
        vocals_path: Path to the isolated vocals audio file
        duration: Optional song duration for placeholder generation.
                  If not provided and placeholder is needed, defaults to 180s.

    Returns:
        List of LyricWord objects with text and timing
    """
    # Default duration for placeholder generation
    placeholder_duration = duration if duration is not None else 180.0

    # Check if the vocals file has content
    if not vocals_path.exists() or vocals_path.stat().st_size == 0:
        logger.warning(f"Vocals file is empty or missing: {vocals_path}")
        return _get_placeholder_lyrics(placeholder_duration)

    if WHISPER_AVAILABLE:
        try:
            return await transcribe_lyrics_whisper(vocals_path)
        except Exception as e:
            logger.error(f"Whisper transcription failed: {e}")
            if SPEECH_RECOGNITION_AVAILABLE:
                return await transcribe_lyrics_speech_recognition(vocals_path)
            return _get_placeholder_lyrics(placeholder_duration)

    if SPEECH_RECOGNITION_AVAILABLE:
        try:
            return await transcribe_lyrics_speech_recognition(vocals_path)
        except Exception as e:
            logger.error(f"speech_recognition transcription failed: {e}")
            return _get_placeholder_lyrics(placeholder_duration)

    return _get_placeholder_lyrics(placeholder_duration)


def _get_placeholder_lyrics(duration: float = 180.0) -> list[LyricWord]:
    """
    Generate realistic placeholder lyrics for development/testing.

    Creates lyrics with:
    - Phrases spread across the song duration
    - Realistic word timing (0.2-0.8 seconds per word)
    - Gaps between phrases for breathing/instrumental sections
    - Placeholder text indicating this is mock data

    Args:
        duration: Song duration in seconds

    Returns:
        List of LyricWord objects with timing
    """
    import random

    logger.info(f"Generating placeholder lyrics for {duration:.1f}s")

    # Placeholder phrases to cycle through
    # These indicate to the developer that real lyrics would appear here
    placeholder_phrases = [
        ["[Verse", "lyrics", "will", "appear", "here]"],
        ["[Singing", "along", "with", "the", "melody]"],
        ["[Words", "transcribed", "from", "vocals]"],
        ["[Placeholder", "text", "for", "UI", "testing]"],
        ["[Lyrics", "loading", "please", "wait]"],
        ["[This", "is", "where", "lyrics", "display]"],
        ["[Karaoke", "text", "will", "show", "here]"],
        ["[Mock", "data", "for", "development]"],
    ]

    # Use consistent seed for reproducible results
    random.seed(int(duration * 100))

    lyrics = []
    current_time = 1.0  # Start slightly after the beginning

    phrase_index = 0
    while current_time < duration - 2.0:  # Leave room at the end
        # Get the next phrase (cycle through)
        phrase_words = placeholder_phrases[phrase_index % len(placeholder_phrases)]
        phrase_index += 1

        # Generate timing for each word in the phrase
        for word in phrase_words:
            # Word duration: 0.2-0.6 seconds for short words, 0.4-0.8 for longer
            base_duration = 0.3 if len(word) < 5 else 0.5
            word_duration = base_duration + random.uniform(-0.1, 0.2)
            word_duration = max(0.2, min(0.8, word_duration))

            # Small gap between words (0.05-0.15 seconds)
            word_gap = random.uniform(0.05, 0.15)

            word_start = current_time
            word_end = current_time + word_duration

            lyrics.append(LyricWord(
                text=word,
                start=word_start,
                end=word_end
            ))

            current_time = word_end + word_gap

        # Gap between phrases (1.5-4 seconds for breathing/instrumental)
        phrase_gap = random.uniform(1.5, 4.0)
        current_time += phrase_gap

        # Check if we've gone past the duration
        if current_time >= duration - 2.0:
            break

    logger.info(f"Generated {len(lyrics)} placeholder lyric words")
    return lyrics


def _get_unavailable_placeholder() -> list[LyricWord]:
    """
    Return a message indicating lyrics are not available.

    This is shown when no transcription method is available.
    """
    logger.warning("No lyrics transcription method available")
    return [
        LyricWord(
            text="[Lyrics transcription unavailable]",
            start=0.0,
            end=3.0
        ),
        LyricWord(
            text="[Install whisper-timestamped or speech_recognition for lyrics]",
            start=3.5,
            end=7.0
        ),
    ]


async def transcribe_lyrics_speech_recognition(vocals_path: Path) -> list[LyricWord]:
    """
    Transcribe lyrics using the speech_recognition library.

    Uses Google's Web Speech API (free tier, requires internet).
    Note: This provides segment-level timing, not word-level.

    Requires: pip install SpeechRecognition pydub
    """
    import speech_recognition as sr
    from pydub import AudioSegment
    import tempfile
    import os

    logger.info(f"Transcribing with speech_recognition from: {vocals_path}")

    # speech_recognition works best with WAV files
    # Convert if necessary
    audio_path = vocals_path
    temp_wav = None

    if vocals_path.suffix.lower() not in ['.wav']:
        try:
            audio = AudioSegment.from_file(str(vocals_path))
            temp_wav = tempfile.NamedTemporaryFile(suffix='.wav', delete=False)
            audio.export(temp_wav.name, format='wav')
            audio_path = Path(temp_wav.name)
        except Exception as e:
            logger.warning(f"Could not convert audio: {e}")
            # Try with original file anyway

    try:
        recognizer = sr.Recognizer()

        # Load the audio file
        with sr.AudioFile(str(audio_path)) as source:
            # Get audio duration for segmentation
            duration = source.DURATION

            # Process in chunks for better timing (30 second chunks)
            chunk_duration = 30.0
            lyrics = []
            current_time = 0.0

            while current_time < duration:
                chunk_end = min(current_time + chunk_duration, duration)

                # Record the chunk
                with sr.AudioFile(str(audio_path)) as chunk_source:
                    audio_data = recognizer.record(
                        chunk_source,
                        offset=current_time,
                        duration=chunk_end - current_time
                    )

                try:
                    # Use Google Web Speech API
                    text = recognizer.recognize_google(audio_data)

                    # Split into words and estimate timing
                    words = text.split()
                    if words:
                        chunk_length = chunk_end - current_time
                        word_duration = chunk_length / len(words)

                        for i, word in enumerate(words):
                            word_start = current_time + (i * word_duration)
                            word_end = word_start + word_duration * 0.8  # Small gap

                            lyrics.append(
                                LyricWord(
                                    text=word,
                                    start=word_start,
                                    end=word_end
                                )
                            )

                except sr.UnknownValueError:
                    # No speech detected in this chunk
                    logger.debug(f"No speech detected at {current_time:.1f}s")
                except sr.RequestError as e:
                    logger.warning(f"Google API error: {e}")

                current_time = chunk_end

        if not lyrics:
            logger.warning("No lyrics detected")
            return _get_unavailable_placeholder()

        logger.info(f"Transcribed {len(lyrics)} words with speech_recognition")
        return lyrics

    finally:
        # Clean up temp file
        if temp_wav:
            try:
                os.unlink(temp_wav.name)
            except Exception:
                pass


async def transcribe_lyrics_whisper(vocals_path: Path) -> list[LyricWord]:
    """
    Transcribe lyrics using OpenAI Whisper with word-level timestamps.

    Provides the highest accuracy transcription with precise word timing.

    Requires: pip install openai-whisper whisper-timestamped
    """
    import whisper_timestamped as whisper

    logger.info(f"Transcribing with Whisper from: {vocals_path}")

    # Load model (cached after first load)
    # Options: tiny, base, small, medium, large
    model = whisper.load_model("base")

    # Load and transcribe
    audio = whisper.load_audio(str(vocals_path))
    result = whisper.transcribe(
        model,
        audio,
        language="en",
        detect_disfluencies=True,  # Handle "um", "uh", etc.
    )

    # Extract word-level timestamps
    lyrics = []
    for segment in result.get("segments", []):
        for word in segment.get("words", []):
            text = word.get("text", "").strip()
            if text:
                lyrics.append(
                    LyricWord(
                        text=text,
                        start=word["start"],
                        end=word["end"],
                    )
                )

    logger.info(f"Transcribed {len(lyrics)} words with Whisper")
    return lyrics
