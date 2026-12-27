import { useMemo } from 'react'
import type { LyricWord } from '../types/song'

interface LyricsDisplayProps {
  lyrics: LyricWord[]
  currentTime: number
}

// Group words into lines based on timing gaps
function groupWordsIntoLines(lyrics: LyricWord[]): LyricWord[][] {
  if (lyrics.length === 0) return []

  const lines: LyricWord[][] = []
  let currentLine: LyricWord[] = []

  for (let i = 0; i < lyrics.length; i++) {
    const word = lyrics[i]
    const prevWord = lyrics[i - 1]

    // Start a new line if there's a significant gap (> 1.5 seconds) or line break
    if (prevWord && (word.start - prevWord.end > 1.5)) {
      if (currentLine.length > 0) {
        lines.push(currentLine)
        currentLine = []
      }
    }

    currentLine.push(word)

    // Also break lines if they get too long (more than ~10 words)
    if (currentLine.length >= 10) {
      lines.push(currentLine)
      currentLine = []
    }
  }

  if (currentLine.length > 0) {
    lines.push(currentLine)
  }

  return lines
}

export function LyricsDisplay({ lyrics, currentTime }: LyricsDisplayProps) {
  // Group lyrics into lines
  const lines = useMemo(() => groupWordsIntoLines(lyrics), [lyrics])

  // Find current line index
  const currentLineIndex = useMemo(() => {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const lineStart = line[0]?.start ?? 0
      const lineEnd = line[line.length - 1]?.end ?? 0

      if (currentTime >= lineStart - 0.5 && currentTime <= lineEnd + 0.5) {
        return i
      }
      // If we're between lines, show the upcoming line
      if (i < lines.length - 1) {
        const nextLineStart = lines[i + 1][0]?.start ?? 0
        if (currentTime > lineEnd && currentTime < nextLineStart) {
          return i + 1
        }
      }
    }
    // Default to the closest upcoming line
    for (let i = 0; i < lines.length; i++) {
      if (lines[i][0]?.start > currentTime) {
        return Math.max(0, i - 1)
      }
    }
    return Math.max(0, lines.length - 1)
  }, [lines, currentTime])

  if (lyrics.length === 0) {
    return (
      <div className="rounded-xl border border-slate-700/50 bg-gradient-to-br from-slate-800 to-slate-900 p-6 shadow-lg">
        <h3 className="mb-2 text-sm font-semibold text-slate-200">Lyrics</h3>
        <p className="text-slate-500">No lyrics available</p>
      </div>
    )
  }

  // Get previous, current, and next lines
  const prevLine = currentLineIndex > 0 ? lines[currentLineIndex - 1] : null
  const currentLine = lines[currentLineIndex]
  const nextLine = currentLineIndex < lines.length - 1 ? lines[currentLineIndex + 1] : null

  return (
    <div className="rounded-xl border border-slate-700/50 bg-gradient-to-br from-slate-800 to-slate-900 p-6 shadow-lg overflow-hidden">
      <h3 className="mb-4 text-sm font-semibold text-slate-200">Lyrics</h3>

      <div className="relative min-h-[140px] flex flex-col justify-center">
        {/* Previous line - faded */}
        <div className="h-8 mb-2 overflow-hidden">
          {prevLine && (
            <div className="text-center text-slate-500 text-sm tracking-wide transition-all duration-500 transform translate-y-0 opacity-50">
              {prevLine.map((word, idx) => (
                <span key={`prev-${word.start}-${idx}`} className="mx-1">
                  {word.text}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Current line - prominent with word highlighting */}
        <div className="py-3 overflow-visible">
          <div className="text-center text-2xl font-medium tracking-wide leading-relaxed">
            {currentLine?.map((word, idx) => {
              const isCurrentWord = currentTime >= word.start && currentTime <= word.end
              const isPastWord = currentTime > word.end
              const isUpcoming = currentTime < word.start

              // Calculate progress through the current word for gradient effect
              const wordProgress = isCurrentWord
                ? Math.min(1, (currentTime - word.start) / (word.end - word.start))
                : isPastWord
                ? 1
                : 0

              return (
                <span
                  key={`current-${word.start}-${idx}`}
                  className="relative inline-block mx-1"
                >
                  {/* Bouncing ball indicator */}
                  {isCurrentWord && (
                    <span
                      className="absolute -top-5 left-1/2 transform -translate-x-1/2 animate-bounce"
                      style={{
                        animationDuration: '0.6s',
                      }}
                    >
                      <span className="block w-2 h-2 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 shadow-lg shadow-primary-500/50" />
                    </span>
                  )}

                  {/* Word with highlight effect */}
                  <span
                    className={`
                      relative z-10 transition-all duration-150
                      ${isCurrentWord ? 'text-white scale-110 drop-shadow-lg' : ''}
                      ${isPastWord ? 'text-primary-400' : ''}
                      ${isUpcoming ? 'text-slate-300' : ''}
                    `}
                    style={{
                      // Gradient text fill effect for current word
                      ...(isCurrentWord && {
                        background: `linear-gradient(90deg, #60a5fa ${wordProgress * 100}%, #94a3b8 ${wordProgress * 100}%)`,
                        WebkitBackgroundClip: 'text',
                        WebkitTextFillColor: 'transparent',
                        backgroundClip: 'text',
                      }),
                    }}
                  >
                    {word.text}
                  </span>

                  {/* Glow effect for current word */}
                  {isCurrentWord && (
                    <span
                      className="absolute inset-0 blur-sm opacity-50"
                      style={{
                        background: 'linear-gradient(90deg, #3b82f6, #60a5fa)',
                        WebkitBackgroundClip: 'text',
                        WebkitTextFillColor: 'transparent',
                        backgroundClip: 'text',
                      }}
                    >
                      {word.text}
                    </span>
                  )}
                </span>
              )
            })}
          </div>
        </div>

        {/* Next line - preview */}
        <div className="h-8 mt-2 overflow-hidden">
          {nextLine && (
            <div className="text-center text-slate-400 text-sm tracking-wide transition-all duration-500 transform translate-y-0 opacity-70">
              {nextLine.map((word, idx) => (
                <span key={`next-${word.start}-${idx}`} className="mx-1">
                  {word.text}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Progress indicator dots */}
        <div className="flex justify-center gap-1.5 mt-4">
          {lines.slice(Math.max(0, currentLineIndex - 2), currentLineIndex + 3).map((_, idx) => {
            const actualIdx = Math.max(0, currentLineIndex - 2) + idx
            const isCurrent = actualIdx === currentLineIndex

            return (
              <span
                key={`dot-${actualIdx}`}
                className={`
                  rounded-full transition-all duration-300
                  ${isCurrent
                    ? 'w-4 h-1.5 bg-primary-500'
                    : 'w-1.5 h-1.5 bg-slate-600'
                  }
                `}
              />
            )
          })}
        </div>
      </div>
    </div>
  )
}
