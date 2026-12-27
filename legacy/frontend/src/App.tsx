import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { UploadPanel } from './components/UploadPanel'
import { SongPlayer } from './components/SongPlayer'
import { api } from './api/client'
import type { SongMetadata } from './types/song'

function App() {
  const [selectedSongId, setSelectedSongId] = useState<string | null>(null)

  const { data: songs = [], refetch: refetchSongs } = useQuery({
    queryKey: ['songs'],
    queryFn: api.listSongs,
  })

  const { data: selectedSong } = useQuery({
    queryKey: ['song', selectedSongId],
    queryFn: () => api.getSong(selectedSongId!),
    enabled: !!selectedSongId,
    refetchInterval: (query) => {
      const song = query.state.data as SongMetadata | undefined
      if (song?.status === 'processing' || song?.status === 'pending') {
        return 2000 // Poll every 2s while processing
      }
      return false
    },
  })

  return (
    <div className="min-h-screen text-white">
      {/* Header with gradient border */}
      <header className="relative border-b border-slate-700/50 bg-slate-900/80 backdrop-blur-sm px-6 py-4">
        <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-primary-500/50 to-transparent" />
        <div className="container mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">
              <span className="bg-gradient-to-r from-primary-400 to-primary-600 bg-clip-text text-transparent">
                Resonate
              </span>
            </h1>
            <p className="text-sm text-slate-400">Learn to sing and play along</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-500/10 px-3 py-1 text-xs font-medium text-primary-400">
              <span className="h-1.5 w-1.5 rounded-full bg-primary-400 animate-pulse" />
              Ready
            </span>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        {!selectedSong ? (
          <div className="grid gap-8 lg:grid-cols-2 animate-fade-in">
            <UploadPanel
              onUploadComplete={(songId) => {
                setSelectedSongId(songId)
                refetchSongs()
              }}
            />

            <div className="rounded-xl border border-slate-700/50 bg-gradient-to-br from-slate-800 to-slate-900 p-6 shadow-lg">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-slate-100">Your Songs</h2>
                {songs.length > 0 && (
                  <span className="rounded-full bg-slate-700 px-2.5 py-0.5 text-xs font-medium text-slate-300">
                    {songs.length} {songs.length === 1 ? 'song' : 'songs'}
                  </span>
                )}
              </div>

              {songs.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <div className="mb-4 rounded-full bg-slate-800 p-4">
                    <svg
                      className="h-8 w-8 text-slate-500"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.5}
                        d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"
                      />
                    </svg>
                  </div>
                  <p className="text-slate-400">No songs uploaded yet</p>
                  <p className="mt-1 text-sm text-slate-500">
                    Upload a song to get started
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {songs.map((song: SongMetadata, index: number) => (
                    <li
                      key={song.id}
                      className="animate-slide-in"
                      style={{ animationDelay: `${index * 50}ms` }}
                    >
                      <button
                        onClick={() => setSelectedSongId(song.id)}
                        className="group w-full rounded-lg bg-slate-800/50 px-4 py-3 text-left
                                   border border-transparent
                                   transition-all duration-200
                                   hover:bg-slate-700/50 hover:border-slate-600/50 hover:shadow-lg"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-500/10 text-primary-400 transition-colors group-hover:bg-primary-500/20">
                              <svg
                                className="h-5 w-5"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"
                                />
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                                />
                              </svg>
                            </div>
                            <div>
                              <div className="font-medium text-slate-100 group-hover:text-white">
                                {song.title}
                              </div>
                              <div className="flex items-center gap-2 text-sm text-slate-400">
                                <StatusBadge status={song.status} />
                                {song.duration > 0 && (
                                  <span>
                                    {Math.floor(song.duration / 60)}:
                                    {String(Math.floor(song.duration % 60)).padStart(2, '0')}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <svg
                            className="h-5 w-5 text-slate-500 transition-transform group-hover:translate-x-1 group-hover:text-primary-400"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M9 5l7 7-7 7"
                            />
                          </svg>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : (
          <div className="animate-fade-in">
            <button
              onClick={() => setSelectedSongId(null)}
              className="group mb-6 inline-flex items-center gap-2 rounded-lg bg-slate-800/50 px-4 py-2 text-sm font-medium text-slate-300
                         transition-all duration-200 hover:bg-slate-700/50 hover:text-primary-400"
            >
              <svg
                className="h-4 w-4 transition-transform group-hover:-translate-x-1"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M15 19l-7-7 7-7"
                />
              </svg>
              Back to library
            </button>
            <SongPlayer song={selectedSong} />
          </div>
        )}
      </main>

      {/* Footer gradient line */}
      <div className="fixed bottom-0 inset-x-0 h-1 bg-gradient-to-r from-primary-600/0 via-primary-500/30 to-primary-600/0" />
    </div>
  )
}

// Status badge component
function StatusBadge({ status }: { status: string }) {
  const statusConfig: Record<string, { color: string; label: string }> = {
    ready: { color: 'bg-green-500/20 text-green-400', label: 'Ready' },
    processing: { color: 'bg-amber-500/20 text-amber-400', label: 'Processing' },
    pending: { color: 'bg-slate-500/20 text-slate-400', label: 'Pending' },
    failed: { color: 'bg-red-500/20 text-red-400', label: 'Failed' },
  }

  const config = statusConfig[status] || statusConfig.pending

  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${config.color}`}>
      {status === 'processing' && (
        <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
      )}
      {config.label}
    </span>
  )
}

export default App
