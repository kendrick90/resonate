import { useEffect, useRef, useState } from 'react'
import WaveSurfer from 'wavesurfer.js'

interface WaveformDisplayProps {
  audioUrl: string | undefined
  currentTime: number
  duration: number
  onSeek: (time: number) => void
}

export function WaveformDisplay({
  audioUrl,
  currentTime,
  duration,
  onSeek,
}: WaveformDisplayProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const wavesurferRef = useRef<WaveSurfer | null>(null)
  const [isReady, setIsReady] = useState(false)
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    if (!containerRef.current || !audioUrl) return

    // Reset states when audio URL changes
    setIsReady(false)
    setLoadError(false)

    const wavesurfer = WaveSurfer.create({
      container: containerRef.current,
      waveColor: '#475569',
      progressColor: '#0ea5e9',
      cursorColor: '#f97316',
      cursorWidth: 2,
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      height: 80,
      normalize: true,
      interact: true,
    })

    wavesurfer.load(audioUrl)

    wavesurfer.on('ready', () => {
      setIsReady(true)
      setLoadError(false)
    })

    wavesurfer.on('error', () => {
      setLoadError(true)
      setIsReady(false)
    })

    wavesurfer.on('click', (relativeX) => {
      const seekTime = relativeX * duration
      onSeek(seekTime)
    })

    wavesurferRef.current = wavesurfer

    return () => {
      wavesurfer.destroy()
    }
  }, [audioUrl, duration, onSeek])

  // Sync external time changes to wavesurfer
  useEffect(() => {
    if (wavesurferRef.current && isReady && duration > 0) {
      const progress = currentTime / duration
      wavesurferRef.current.seekTo(progress)
    }
  }, [currentTime, duration, isReady])

  return (
    <div className="rounded-lg border border-slate-700 bg-slate-800 p-4">
      <div ref={containerRef} className="w-full" />
      {!isReady && !loadError && audioUrl && (
        <div className="flex h-20 items-center justify-center">
          <p className="text-sm text-slate-400">Loading waveform...</p>
        </div>
      )}
      {loadError && (
        <div className="flex h-20 items-center justify-center">
          <p className="text-sm text-slate-500">Could not load waveform</p>
        </div>
      )}
      {!audioUrl && (
        <div className="flex h-20 items-center justify-center">
          <p className="text-sm text-slate-500">No audio available</p>
        </div>
      )}
    </div>
  )
}
