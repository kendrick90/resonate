import { useState, useEffect, useRef, useCallback } from 'react'
import type { SongMetadata } from '../types/song'
import { WaveformDisplay } from './WaveformDisplay'
import { PitchVisualizer } from './PitchVisualizer'
import { LyricsDisplay } from './LyricsDisplay'
import { ChordDisplay } from './ChordDisplay'
import { useMicrophone } from '../hooks/useMicrophone'

interface SongPlayerProps {
  song: SongMetadata | undefined
}

export function SongPlayer({ song }: SongPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [vocalsMuted, setVocalsMuted] = useState(false)
  const [showMicFeedback, setShowMicFeedback] = useState(false)
  const [stemsAvailable, setStemsAvailable] = useState(false)
  const [vocalsLoaded, setVocalsLoaded] = useState(false)

  const audioRef = useRef<HTMLAudioElement>(null)
  const vocalsRef = useRef<HTMLAudioElement>(null)

  const { userPitch, startMicrophone, stopMicrophone, isListening } = useMicrophone()

  // Check if stems (vocals) are actually available and not empty placeholders
  useEffect(() => {
    if (!song?.vocals_url) {
      setStemsAvailable(false)
      setVocalsLoaded(false)
      return
    }

    // Probe the vocals URL to check if it has actual content
    const checkVocals = async () => {
      try {
        const response = await fetch(song.vocals_url!, { method: 'HEAD' })
        const contentLength = response.headers.get('content-length')
        // Consider files under 1KB as empty placeholders
        const hasContent = contentLength && parseInt(contentLength, 10) > 1024
        setStemsAvailable(!!hasContent)
        setVocalsLoaded(!!hasContent)
      } catch {
        setStemsAvailable(false)
        setVocalsLoaded(false)
      }
    }

    checkVocals()
  }, [song?.vocals_url])

  // Sync vocals audio with main audio
  useEffect(() => {
    if (stemsAvailable && vocalsRef.current && audioRef.current) {
      vocalsRef.current.currentTime = audioRef.current.currentTime
    }
  }, [currentTime, stemsAvailable])

  const handleTimeUpdate = useCallback(() => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime)
    }
  }, [])

  const handlePlayPause = () => {
    if (!audioRef.current) return

    if (isPlaying) {
      audioRef.current.pause()
      if (stemsAvailable && vocalsRef.current) {
        vocalsRef.current.pause()
      }
    } else {
      audioRef.current.play()
      if (stemsAvailable && !vocalsMuted && vocalsRef.current) {
        vocalsRef.current.play()
      }
    }
    setIsPlaying(!isPlaying)
  }

  const handleSeek = (time: number) => {
    if (audioRef.current) {
      audioRef.current.currentTime = time
      if (vocalsRef.current) {
        vocalsRef.current.currentTime = time
      }
      setCurrentTime(time)
    }
  }

  const toggleVocals = () => {
    if (!stemsAvailable) return
    if (vocalsRef.current) {
      vocalsRef.current.muted = !vocalsMuted
      setVocalsMuted(!vocalsMuted)
    }
  }

  const toggleMic = () => {
    if (showMicFeedback) {
      stopMicrophone()
    } else {
      startMicrophone()
    }
    setShowMicFeedback(!showMicFeedback)
  }

  if (!song) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-slate-700 bg-slate-800">
        <p className="text-slate-400">Loading song...</p>
      </div>
    )
  }

  if (song.status === 'processing' || song.status === 'pending') {
    return (
      <div className="rounded-lg border border-slate-700 bg-slate-800 p-8">
        <h2 className="mb-4 text-xl font-semibold">{song.title}</h2>
        <div className="flex items-center gap-3">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-500 border-t-transparent" />
          <p className="text-slate-400">
            Processing audio... This may take a few moments.
          </p>
        </div>
        <p className="mt-2 text-sm text-slate-500">
          Extracting vocals, chords, and melody
        </p>
      </div>
    )
  }

  if (song.status === 'failed') {
    return (
      <div className="rounded-lg border border-red-700 bg-red-900/20 p-8">
        <h2 className="mb-2 text-xl font-semibold">{song.title}</h2>
        <p className="text-red-400">Processing failed. Please try uploading again.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Hidden audio elements */}
      {/* Use original audio as main source - instrumental may be empty placeholder */}
      <audio
        ref={audioRef}
        src={song.audio_url}
        onTimeUpdate={handleTimeUpdate}
        onEnded={() => setIsPlaying(false)}
      />
      {/* Only load vocals if stems are actually available */}
      {stemsAvailable && vocalsLoaded && (
        <audio
          ref={vocalsRef}
          src={song.vocals_url}
          muted={vocalsMuted}
        />
      )}

      {/* Header */}
      <div className="rounded-xl border border-slate-700/50 bg-gradient-to-br from-slate-800 to-slate-900 p-5 shadow-lg">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-white">{song.title}</h2>
            {(song.key || song.tempo) && (
              <div className="mt-2 flex items-center gap-3">
                {song.key && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-500/10 px-3 py-1 text-xs font-medium text-primary-400">
                    <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
                    </svg>
                    Key: {song.key}
                  </span>
                )}
                {song.tempo && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-400">
                    <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    {Math.round(song.tempo)} BPM
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="flex gap-3">
            {stemsAvailable ? (
              <button
                onClick={toggleVocals}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-all duration-200 active:scale-95 ${
                  vocalsMuted
                    ? 'bg-gradient-to-r from-orange-600 to-orange-500 text-white shadow-lg shadow-orange-500/25'
                    : 'bg-slate-700/50 text-slate-300 hover:bg-slate-600/50 hover:text-white'
                }`}
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  {vocalsMuted ? (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                  ) : (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                  )}
                </svg>
                {vocalsMuted ? 'Vocals Off' : 'Vocals On'}
              </button>
            ) : (
              <span className="inline-flex items-center gap-2 rounded-lg bg-slate-800/50 px-4 py-2.5 text-sm text-slate-500">
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                </svg>
                No stems
              </span>
            )}
            <button
              onClick={toggleMic}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-all duration-200 active:scale-95 ${
                showMicFeedback
                  ? 'bg-gradient-to-r from-green-600 to-green-500 text-white shadow-lg shadow-green-500/25'
                  : 'bg-slate-700/50 text-slate-300 hover:bg-slate-600/50 hover:text-white'
              }`}
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                {showMicFeedback ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                )}
              </svg>
              {showMicFeedback ? 'Mic On' : 'Mic Off'}
            </button>
          </div>
        </div>
      </div>

      {/* Waveform */}
      <WaveformDisplay
        audioUrl={song.audio_url}
        currentTime={currentTime}
        duration={song.duration}
        onSeek={handleSeek}
      />

      {/* Pitch visualizer */}
      <PitchVisualizer
        melodyCurve={song.melody_curve}
        currentTime={currentTime}
        userPitch={showMicFeedback ? userPitch : null}
        duration={song.duration}
      />

      {/* Chords */}
      <ChordDisplay
        chords={song.chords}
        currentTime={currentTime}
      />

      {/* Lyrics */}
      <LyricsDisplay
        lyrics={song.lyrics}
        currentTime={currentTime}
      />

      {/* Transport controls */}
      <div className="rounded-xl border border-slate-700/50 bg-gradient-to-br from-slate-800 to-slate-900 p-6 shadow-lg">
        <div className="flex items-center justify-center gap-6">
          <button
            onClick={() => handleSeek(Math.max(0, currentTime - 10))}
            className="group flex h-12 w-12 items-center justify-center rounded-full bg-slate-700/50 text-slate-300 transition-all duration-200 hover:bg-slate-600/50 hover:text-white active:scale-95"
            title="Rewind 10 seconds"
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12.066 11.2a1 1 0 000 1.6l5.334 4A1 1 0 0019 16V8a1 1 0 00-1.6-.8l-5.333 4zM4.066 11.2a1 1 0 000 1.6l5.334 4A1 1 0 0011 16V8a1 1 0 00-1.6-.8l-5.334 4z" />
            </svg>
          </button>

          <button
            onClick={handlePlayPause}
            className="group relative flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-primary-500 to-primary-600 text-white shadow-lg shadow-primary-500/30 transition-all duration-200 hover:from-primary-400 hover:to-primary-500 hover:shadow-xl hover:shadow-primary-500/40 active:scale-95"
          >
            <span className="absolute inset-0 rounded-full bg-primary-400/20 animate-ping opacity-0 group-hover:opacity-100" />
            {isPlaying ? (
              <svg className="h-7 w-7" fill="currentColor" viewBox="0 0 24 24">
                <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
              </svg>
            ) : (
              <svg className="h-7 w-7 ml-1" fill="currentColor" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </button>

          <button
            onClick={() => handleSeek(Math.min(song.duration, currentTime + 10))}
            className="group flex h-12 w-12 items-center justify-center rounded-full bg-slate-700/50 text-slate-300 transition-all duration-200 hover:bg-slate-600/50 hover:text-white active:scale-95"
            title="Forward 10 seconds"
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.933 12.8a1 1 0 000-1.6L6.6 7.2A1 1 0 005 8v8a1 1 0 001.6.8l5.333-4zM19.933 12.8a1 1 0 000-1.6l-5.333-4A1 1 0 0013 8v8a1 1 0 001.6.8l5.333-4z" />
            </svg>
          </button>
        </div>

        {/* Progress bar */}
        <div className="mt-4 flex items-center gap-3">
          <span className="min-w-[3rem] text-right text-sm font-medium text-slate-400">
            {formatTime(currentTime)}
          </span>
          <div
            className="relative flex-1 h-2 rounded-full bg-slate-700/50 overflow-hidden cursor-pointer group"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              const percent = (e.clientX - rect.left) / rect.width
              handleSeek(percent * song.duration)
            }}
          >
            <div
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-primary-500 to-primary-400 rounded-full transition-all duration-100"
              style={{ width: `${(currentTime / song.duration) * 100}%` }}
            />
            <div
              className="absolute top-1/2 -translate-y-1/2 h-4 w-4 rounded-full bg-white shadow-lg shadow-primary-500/30 transition-all duration-100 opacity-0 group-hover:opacity-100"
              style={{ left: `calc(${(currentTime / song.duration) * 100}% - 8px)` }}
            />
          </div>
          <span className="min-w-[3rem] text-sm font-medium text-slate-400">
            {formatTime(song.duration)}
          </span>
        </div>
      </div>
    </div>
  )
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}
