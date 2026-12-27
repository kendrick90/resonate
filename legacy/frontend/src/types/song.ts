export interface LyricWord {
  text: string
  start: number
  end: number
}

export interface Chord {
  name: string
  time: number
  duration?: number
}

export interface PitchPoint {
  time: number
  frequency: number
  confidence: number
}

export type ProcessingStatus = 'pending' | 'processing' | 'completed' | 'failed'

export interface SongMetadata {
  id: string
  title: string
  original_filename: string
  duration: number
  sample_rate: number
  status: ProcessingStatus

  audio_url?: string
  vocals_url?: string
  instrumental_url?: string
  drums_url?: string
  bass_url?: string

  lyrics: LyricWord[]
  chords: Chord[]
  melody_curve: PitchPoint[]

  key?: string
  tempo?: number
}

export interface SongUploadResponse {
  id: string
  message: string
  status: ProcessingStatus
}
