import { useEffect, useState } from 'react'
import type { Chord } from '../types/song'

interface ChordDisplayProps {
  chords: Chord[]
  currentTime: number
}

// Guitar chord diagrams with finger positions
// Format: [fret positions for strings E A D G B e], [finger numbers 1-4 or 0 for open, -1 for muted]
interface ChordDiagramData {
  frets: string[]
  fingers: number[]
  barreInfo?: { fret: number; startString: number; endString: number }
}

const CHORD_DIAGRAMS: Record<string, ChordDiagramData> = {
  C: { frets: ['x', '3', '2', '0', '1', '0'], fingers: [-1, 3, 2, 0, 1, 0] },
  D: { frets: ['x', 'x', '0', '2', '3', '2'], fingers: [-1, -1, 0, 1, 3, 2] },
  E: { frets: ['0', '2', '2', '1', '0', '0'], fingers: [0, 2, 3, 1, 0, 0] },
  F: { frets: ['1', '3', '3', '2', '1', '1'], fingers: [1, 3, 4, 2, 1, 1], barreInfo: { fret: 1, startString: 0, endString: 5 } },
  G: { frets: ['3', '2', '0', '0', '0', '3'], fingers: [2, 1, 0, 0, 0, 3] },
  A: { frets: ['x', '0', '2', '2', '2', '0'], fingers: [-1, 0, 1, 2, 3, 0] },
  Am: { frets: ['x', '0', '2', '2', '1', '0'], fingers: [-1, 0, 2, 3, 1, 0] },
  Em: { frets: ['0', '2', '2', '0', '0', '0'], fingers: [0, 2, 3, 0, 0, 0] },
  Dm: { frets: ['x', 'x', '0', '2', '3', '1'], fingers: [-1, -1, 0, 2, 3, 1] },
  Bm: { frets: ['x', '2', '4', '4', '3', '2'], fingers: [-1, 1, 3, 4, 2, 1], barreInfo: { fret: 2, startString: 1, endString: 5 } },
  B: { frets: ['x', '2', '4', '4', '4', '2'], fingers: [-1, 1, 2, 3, 4, 1], barreInfo: { fret: 2, startString: 1, endString: 5 } },
  Cm: { frets: ['x', '3', '5', '5', '4', '3'], fingers: [-1, 1, 3, 4, 2, 1], barreInfo: { fret: 3, startString: 1, endString: 5 } },
}

export function ChordDisplay({ chords, currentTime }: ChordDisplayProps) {
  const [isTransitioning, setIsTransitioning] = useState(false)
  const [displayedChord, setDisplayedChord] = useState<string | null>(null)

  // Find current and upcoming chords
  const currentChordIndex = chords.findIndex((chord, i) => {
    const nextChord = chords[i + 1]
    const endTime = nextChord ? nextChord.time : Infinity
    return currentTime >= chord.time && currentTime < endTime
  })

  const currentChord = chords[currentChordIndex]
  const nextChord = chords[currentChordIndex + 1]

  // Smooth chord transition animation
  useEffect(() => {
    if (currentChord && currentChord.name !== displayedChord) {
      setIsTransitioning(true)
      const timer = setTimeout(() => {
        setDisplayedChord(currentChord.name)
        setIsTransitioning(false)
      }, 150)
      return () => clearTimeout(timer)
    }
  }, [currentChord?.name, displayedChord])

  // Calculate time until next chord for countdown indicator
  const timeUntilNext = nextChord ? nextChord.time - currentTime : null

  if (chords.length === 0) {
    return (
      <div className="rounded-xl border border-slate-700/50 bg-gradient-to-br from-slate-800 to-slate-900 p-4 shadow-lg">
        <h3 className="mb-2 text-sm font-semibold text-slate-200">Guitar Chords</h3>
        <p className="text-slate-500">No chords detected</p>
      </div>
    )
  }

  // Show window of chords
  const visibleChords = chords.filter(
    (chord) => chord.time >= currentTime - 4 && chord.time <= currentTime + 12
  )

  return (
    <div className="rounded-xl border border-slate-700/50 bg-gradient-to-br from-slate-800 to-slate-900 p-4 shadow-lg">
      <h3 className="mb-4 text-sm font-semibold text-slate-200">Guitar Chords</h3>

      {/* Current and next chord display */}
      <div className="mb-5 flex items-start gap-6">
        {/* Current chord - large and prominent */}
        {currentChord && (
          <div
            className={`text-center transition-all duration-300 ${
              isTransitioning ? 'scale-95 opacity-70' : 'scale-100 opacity-100'
            }`}
          >
            <div className="mb-1 text-xs font-medium uppercase tracking-wider text-primary-400">
              Now Playing
            </div>
            <div className="text-4xl font-bold text-white drop-shadow-lg">
              {currentChord.name}
            </div>
            <ChordDiagram chord={currentChord.name} size="large" />
          </div>
        )}

        {/* Next chord preview with countdown */}
        {nextChord && (
          <div className="text-center transition-all duration-500">
            <div className="mb-1 text-xs font-medium uppercase tracking-wider text-slate-500">
              Up Next {timeUntilNext !== null && timeUntilNext < 3 && (
                <span className="ml-1 text-amber-400">
                  ({Math.max(0, Math.ceil(timeUntilNext))}s)
                </span>
              )}
            </div>
            <div className={`text-2xl font-semibold transition-all duration-500 ${
              timeUntilNext !== null && timeUntilNext < 2
                ? 'text-amber-300 scale-105'
                : 'text-slate-400'
            }`}>
              {nextChord.name}
            </div>
            <ChordDiagram
              chord={nextChord.name}
              size="small"
              dimmed={!(timeUntilNext !== null && timeUntilNext < 2)}
            />
          </div>
        )}
      </div>

      {/* Chord timeline with improved styling */}
      <div className="relative">
        <div className="absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-slate-800 to-transparent z-10 pointer-events-none" />
        <div className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-slate-800 to-transparent z-10 pointer-events-none" />

        <div className="flex gap-2 overflow-x-auto pb-2 px-2 scrollbar-thin scrollbar-thumb-slate-600">
          {visibleChords.map((chord, index) => {
            const isCurrent = currentChord && chord.time === currentChord.time
            const isPast = chord.time < currentTime - 0.5
            const isUpcoming = !isCurrent && !isPast

            return (
              <div
                key={`${chord.time}-${index}`}
                className={`
                  flex-shrink-0 rounded-lg px-4 py-2 text-sm font-semibold
                  transition-all duration-300 ease-out
                  ${isCurrent
                    ? 'bg-gradient-to-r from-primary-600 to-primary-500 text-white shadow-lg shadow-primary-500/30 scale-105'
                    : ''
                  }
                  ${isPast
                    ? 'bg-slate-800 text-slate-500'
                    : ''
                  }
                  ${isUpcoming
                    ? 'bg-slate-700/50 text-slate-300 hover:bg-slate-700'
                    : ''
                  }
                `}
              >
                {chord.name}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

interface ChordDiagramComponentProps {
  chord: string
  size?: 'small' | 'large'
  dimmed?: boolean
}

function ChordDiagram({ chord, size = 'large', dimmed = false }: ChordDiagramComponentProps) {
  // Simplify chord name for lookup (e.g., "Cmaj" -> "C", "Am7" -> "Am")
  const baseChord = chord.replace(/maj|7|9|11|sus|add/gi, '').replace(/min/gi, 'm')
  const diagramData = CHORD_DIAGRAMS[baseChord] || CHORD_DIAGRAMS[chord.charAt(0)]

  if (!diagramData) return null

  const { frets, fingers, barreInfo } = diagramData

  // Determine the fret range to display
  const numericFrets = frets.filter(f => f !== 'x' && f !== '0').map(Number)
  const minFret = numericFrets.length > 0 ? Math.min(...numericFrets) : 1
  const maxFret = numericFrets.length > 0 ? Math.max(...numericFrets) : 4
  const startFret = minFret > 3 ? minFret - 1 : 1
  const displayFrets = 4

  // Size configurations
  const config = size === 'large' ? {
    width: 120,
    height: 140,
    stringSpacing: 18,
    fretSpacing: 24,
    dotRadius: 7,
    fontSize: 10,
    nutHeight: 6,
  } : {
    width: 80,
    height: 100,
    stringSpacing: 12,
    fretSpacing: 18,
    dotRadius: 5,
    fontSize: 8,
    nutHeight: 4,
  }

  const leftPadding = 20
  const topPadding = 20

  // Finger colors
  const fingerColors = ['', '#3b82f6', '#10b981', '#f59e0b', '#ef4444']

  return (
    <div className={`mt-3 inline-block transition-opacity duration-300 ${dimmed ? 'opacity-40' : 'opacity-100'}`}>
      <svg
        width={config.width}
        height={config.height}
        className="drop-shadow-md"
      >
        {/* Background */}
        <rect
          x="0"
          y="0"
          width={config.width}
          height={config.height}
          rx="8"
          fill={dimmed ? '#1e293b' : '#0f172a'}
        />

        {/* Nut (top bar) or fret number */}
        {startFret === 1 ? (
          <rect
            x={leftPadding - 2}
            y={topPadding - config.nutHeight}
            width={config.stringSpacing * 5 + 4}
            height={config.nutHeight}
            rx="2"
            fill="#e2e8f0"
          />
        ) : (
          <text
            x={leftPadding - 15}
            y={topPadding + config.fretSpacing / 2 + 4}
            fontSize={config.fontSize}
            fill="#94a3b8"
            textAnchor="middle"
          >
            {startFret}
          </text>
        )}

        {/* Frets (horizontal lines) */}
        {Array.from({ length: displayFrets + 1 }).map((_, i) => (
          <line
            key={`fret-${i}`}
            x1={leftPadding}
            y1={topPadding + i * config.fretSpacing}
            x2={leftPadding + config.stringSpacing * 5}
            y2={topPadding + i * config.fretSpacing}
            stroke="#475569"
            strokeWidth={i === 0 ? 1 : 1}
          />
        ))}

        {/* Strings (vertical lines) */}
        {Array.from({ length: 6 }).map((_, i) => (
          <line
            key={`string-${i}`}
            x1={leftPadding + i * config.stringSpacing}
            y1={topPadding}
            x2={leftPadding + i * config.stringSpacing}
            y2={topPadding + displayFrets * config.fretSpacing}
            stroke="#64748b"
            strokeWidth={1 + (5 - i) * 0.15}
          />
        ))}

        {/* Barre indicator */}
        {barreInfo && (
          <rect
            x={leftPadding + barreInfo.startString * config.stringSpacing - config.dotRadius}
            y={topPadding + (barreInfo.fret - startFret) * config.fretSpacing + config.fretSpacing / 2 - config.dotRadius / 2}
            width={(barreInfo.endString - barreInfo.startString) * config.stringSpacing + config.dotRadius * 2}
            height={config.dotRadius}
            rx={config.dotRadius / 2}
            fill="#3b82f6"
            opacity={0.9}
          />
        )}

        {/* Finger positions and markers */}
        {frets.map((fret, stringIndex) => {
          const x = leftPadding + stringIndex * config.stringSpacing
          const finger = fingers[stringIndex]

          if (fret === 'x') {
            // Muted string - X marker
            return (
              <g key={`marker-${stringIndex}`}>
                <line
                  x1={x - 4}
                  y1={topPadding - 12}
                  x2={x + 4}
                  y2={topPadding - 4}
                  stroke="#ef4444"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
                <line
                  x1={x + 4}
                  y1={topPadding - 12}
                  x2={x - 4}
                  y2={topPadding - 4}
                  stroke="#ef4444"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              </g>
            )
          } else if (fret === '0') {
            // Open string - circle outline
            return (
              <circle
                key={`marker-${stringIndex}`}
                cx={x}
                cy={topPadding - 8}
                r={4}
                fill="none"
                stroke="#22c55e"
                strokeWidth={2}
              />
            )
          } else {
            // Fretted note - filled circle with finger number
            const fretNum = parseInt(fret, 10)
            const y = topPadding + (fretNum - startFret) * config.fretSpacing + config.fretSpacing / 2

            // Skip if this position is covered by a barre
            if (barreInfo && fretNum === barreInfo.fret && stringIndex >= barreInfo.startString && stringIndex <= barreInfo.endString) {
              return null
            }

            return (
              <g key={`marker-${stringIndex}`}>
                {/* Finger dot */}
                <circle
                  cx={x}
                  cy={y}
                  r={config.dotRadius}
                  fill={fingerColors[finger] || '#3b82f6'}
                  className="drop-shadow-sm"
                />
                {/* Finger number */}
                {finger > 0 && size === 'large' && (
                  <text
                    x={x}
                    y={y + 1}
                    fontSize={config.fontSize - 1}
                    fill="white"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontWeight="bold"
                  >
                    {finger}
                  </text>
                )}
              </g>
            )
          }
        })}

        {/* String names */}
        {['E', 'A', 'D', 'G', 'B', 'e'].map((name, i) => (
          <text
            key={`name-${i}`}
            x={leftPadding + i * config.stringSpacing}
            y={config.height - 5}
            fontSize={config.fontSize - 1}
            fill="#64748b"
            textAnchor="middle"
          >
            {name}
          </text>
        ))}
      </svg>
    </div>
  )
}
