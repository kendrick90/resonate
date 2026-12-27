import { useEffect, useRef, useMemo } from 'react'
import type { PitchPoint } from '../types/song'

interface PitchVisualizerProps {
  melodyCurve: PitchPoint[]
  currentTime: number
  userPitch: number | null
  duration: number
}

// Convert Hz to MIDI note number for visualization
function hzToMidi(hz: number): number {
  return 12 * Math.log2(hz / 440) + 69
}

// Get note name from MIDI number
function midiToNoteName(midi: number): string {
  const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  const octave = Math.floor(midi / 12) - 1
  const note = noteNames[Math.round(midi) % 12]
  return `${note}${octave}`
}

// Check if a note is a natural (white key)
function isNaturalNote(midi: number): boolean {
  const noteInOctave = Math.round(midi) % 12
  // C, D, E, F, G, A, B are natural notes (0, 2, 4, 5, 7, 9, 11)
  return [0, 2, 4, 5, 7, 9, 11].includes(noteInOctave)
}

// Smooth curve interpolation using Catmull-Rom splines
function catmullRomSpline(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  t: number
): { x: number; y: number } {
  const t2 = t * t
  const t3 = t2 * t

  const x =
    0.5 *
    (2 * p1.x +
      (-p0.x + p2.x) * t +
      (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
      (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3)

  const y =
    0.5 *
    (2 * p1.y +
      (-p0.y + p2.y) * t +
      (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
      (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)

  return { x, y }
}

export function PitchVisualizer({
  melodyCurve,
  currentTime,
  userPitch,
  duration,
}: PitchVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // Set canvas size
    const rect = canvas.getBoundingClientRect()
    canvas.width = rect.width * window.devicePixelRatio
    canvas.height = rect.height * window.devicePixelRatio
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio)

    const width = rect.width
    const height = rect.height
    const leftMargin = 45 // Space for note labels
    const drawWidth = width - leftMargin

    // Create gradient background
    const bgGradient = ctx.createLinearGradient(0, 0, 0, height)
    bgGradient.addColorStop(0, '#0f172a')
    bgGradient.addColorStop(0.5, '#1e293b')
    bgGradient.addColorStop(1, '#0f172a')
    ctx.fillStyle = bgGradient
    ctx.fillRect(0, 0, width, height)

    // Settings
    const windowSize = 10 // seconds to show
    const startTime = Math.max(0, currentTime - windowSize / 4)
    const endTime = startTime + windowSize

    // Find pitch range in visible window
    const visiblePitches = melodyCurve.filter(
      (p) => p.time >= startTime && p.time <= endTime
    )

    let minMidi = 48 // C3
    let maxMidi = 84 // C6

    if (visiblePitches.length > 0) {
      const midis = visiblePitches.map((p) => hzToMidi(p.frequency))
      minMidi = Math.floor(Math.min(...midis) - 3)
      maxMidi = Math.ceil(Math.max(...midis) + 3)
    }

    // Draw horizontal grid lines (notes) with improved styling
    for (let midi = minMidi; midi <= maxMidi; midi++) {
      const y = height - ((midi - minMidi) / (maxMidi - minMidi)) * height
      const isOctaveC = midi % 12 === 0
      const isNatural = isNaturalNote(midi)

      // Draw grid line
      ctx.strokeStyle = isOctaveC ? '#475569' : isNatural ? '#334155' : '#1e293b'
      ctx.lineWidth = isOctaveC ? 1.5 : 1
      ctx.beginPath()
      ctx.moveTo(leftMargin, y)
      ctx.lineTo(width, y)
      ctx.stroke()

      // Note labels on Y-axis
      if (isNatural || isOctaveC) {
        ctx.font = isOctaveC ? 'bold 11px Inter, system-ui, sans-serif' : '10px Inter, system-ui, sans-serif'
        ctx.fillStyle = isOctaveC ? '#94a3b8' : '#64748b'
        ctx.textAlign = 'right'
        ctx.textBaseline = 'middle'
        ctx.fillText(midiToNoteName(midi), leftMargin - 8, y)
      }
    }

    // Draw vertical separator line for Y-axis
    ctx.strokeStyle = '#334155'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(leftMargin, 0)
    ctx.lineTo(leftMargin, height)
    ctx.stroke()

    // Draw current time marker (playhead) with glow effect
    const playheadX = leftMargin + ((currentTime - startTime) / windowSize) * drawWidth

    // Playhead glow
    const playheadGlow = ctx.createLinearGradient(playheadX - 20, 0, playheadX + 20, 0)
    playheadGlow.addColorStop(0, 'rgba(249, 115, 22, 0)')
    playheadGlow.addColorStop(0.5, 'rgba(249, 115, 22, 0.3)')
    playheadGlow.addColorStop(1, 'rgba(249, 115, 22, 0)')
    ctx.fillStyle = playheadGlow
    ctx.fillRect(playheadX - 20, 0, 40, height)

    // Playhead line
    ctx.strokeStyle = '#f97316'
    ctx.lineWidth = 2
    ctx.shadowColor = '#f97316'
    ctx.shadowBlur = 8
    ctx.beginPath()
    ctx.moveTo(playheadX, 0)
    ctx.lineTo(playheadX, height)
    ctx.stroke()
    ctx.shadowBlur = 0

    // Prepare points for smooth curve rendering
    const points: { x: number; y: number }[] = visiblePitches.map((point) => ({
      x: leftMargin + ((point.time - startTime) / windowSize) * drawWidth,
      y: height - ((hzToMidi(point.frequency) - minMidi) / (maxMidi - minMidi)) * height,
    }))

    // Draw reference melody curve with smooth interpolation and glow
    if (points.length >= 2) {
      // Create gradient for the melody line
      const melodyGradient = ctx.createLinearGradient(leftMargin, 0, width, 0)
      melodyGradient.addColorStop(0, '#06b6d4')
      melodyGradient.addColorStop(0.5, '#0ea5e9')
      melodyGradient.addColorStop(1, '#3b82f6')

      // Draw glow layer
      ctx.strokeStyle = '#0ea5e9'
      ctx.lineWidth = 8
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.globalAlpha = 0.3

      ctx.beginPath()
      for (let i = 0; i < points.length - 1; i++) {
        // Check for gaps (don't connect distant points)
        if (Math.abs(points[i + 1].x - points[i].x) > 50) continue

        const p0 = points[Math.max(0, i - 1)]
        const p1 = points[i]
        const p2 = points[i + 1]
        const p3 = points[Math.min(points.length - 1, i + 2)]

        if (i === 0 || Math.abs(points[i].x - points[i - 1].x) > 50) {
          ctx.moveTo(p1.x, p1.y)
        }

        // Draw smooth curve using Catmull-Rom interpolation
        const steps = 10
        for (let t = 1; t <= steps; t++) {
          const pt = catmullRomSpline(p0, p1, p2, p3, t / steps)
          ctx.lineTo(pt.x, pt.y)
        }
      }
      ctx.stroke()

      // Draw main melody line
      ctx.globalAlpha = 1
      ctx.strokeStyle = melodyGradient
      ctx.lineWidth = 3

      ctx.beginPath()
      for (let i = 0; i < points.length - 1; i++) {
        if (Math.abs(points[i + 1].x - points[i].x) > 50) continue

        const p0 = points[Math.max(0, i - 1)]
        const p1 = points[i]
        const p2 = points[i + 1]
        const p3 = points[Math.min(points.length - 1, i + 2)]

        if (i === 0 || Math.abs(points[i].x - points[i - 1].x) > 50) {
          ctx.moveTo(p1.x, p1.y)
        }

        const steps = 10
        for (let t = 1; t <= steps; t++) {
          const pt = catmullRomSpline(p0, p1, p2, p3, t / steps)
          ctx.lineTo(pt.x, pt.y)
        }
      }
      ctx.stroke()
    }

    // Draw user pitch if available
    if (userPitch && userPitch > 50) {
      const userMidi = hzToMidi(userPitch)
      const userY = height - ((userMidi - minMidi) / (maxMidi - minMidi)) * height

      // Find expected pitch at current time
      const currentPitch = melodyCurve.find(
        (p) => Math.abs(p.time - currentTime) < 0.05
      )

      // Improved color scheme for pitch accuracy
      let pitchColor = '#ef4444' // Red (off pitch)
      let glowColor = 'rgba(239, 68, 68, 0.4)'
      let accuracyLabel = 'Off'

      if (currentPitch) {
        const expectedMidi = hzToMidi(currentPitch.frequency)
        const diff = Math.abs(userMidi - expectedMidi)

        if (diff < 0.3) {
          pitchColor = '#10b981' // Emerald (perfect)
          glowColor = 'rgba(16, 185, 129, 0.5)'
          accuracyLabel = 'Perfect!'
        } else if (diff < 0.7) {
          pitchColor = '#22c55e' // Green (excellent)
          glowColor = 'rgba(34, 197, 94, 0.4)'
          accuracyLabel = 'Great'
        } else if (diff < 1.2) {
          pitchColor = '#84cc16' // Lime (good)
          glowColor = 'rgba(132, 204, 22, 0.4)'
          accuracyLabel = 'Good'
        } else if (diff < 2) {
          pitchColor = '#eab308' // Yellow (close)
          glowColor = 'rgba(234, 179, 8, 0.4)'
          accuracyLabel = 'Close'
        }
      }

      // Draw user pitch indicator with glow
      ctx.shadowColor = pitchColor
      ctx.shadowBlur = 15

      // Outer glow ring
      ctx.fillStyle = glowColor
      ctx.beginPath()
      ctx.arc(playheadX, userY, 16, 0, Math.PI * 2)
      ctx.fill()

      // Main dot
      ctx.fillStyle = pitchColor
      ctx.beginPath()
      ctx.arc(playheadX, userY, 10, 0, Math.PI * 2)
      ctx.fill()

      // Inner highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)'
      ctx.beginPath()
      ctx.arc(playheadX - 3, userY - 3, 4, 0, Math.PI * 2)
      ctx.fill()

      ctx.shadowBlur = 0

      // Draw pitch label with accuracy
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 12px Inter, system-ui, sans-serif'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(`${midiToNoteName(userMidi)} - ${accuracyLabel}`, playheadX + 20, userY)
    }
  }, [melodyCurve, currentTime, userPitch, duration])

  return (
    <div className="rounded-xl border border-slate-700/50 bg-gradient-to-br from-slate-800 to-slate-900 p-4 shadow-lg">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-200">Pitch / Melody</h3>
        <div className="flex gap-4 text-xs">
          <span className="flex items-center gap-1.5 text-slate-400">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 shadow-sm shadow-cyan-500/50" />
            Reference melody
          </span>
          <span className="flex items-center gap-1.5 text-slate-400">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-gradient-to-r from-green-400 to-emerald-500 shadow-sm shadow-green-500/50" />
            Your pitch
          </span>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        className="h-56 w-full rounded-lg"
        style={{ height: '224px' }}
      />
      <div className="mt-2 flex justify-center gap-6 text-[10px] text-slate-500">
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" /> Perfect
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-green-500" /> Great
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-lime-500" /> Good
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-yellow-500" /> Close
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-red-500" /> Off
        </span>
      </div>
    </div>
  )
}
