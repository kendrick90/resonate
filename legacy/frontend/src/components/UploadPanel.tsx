import { useState, useRef } from 'react'
import { api } from '../api/client'

interface UploadPanelProps {
  onUploadComplete: (songId: string) => void
}

export function UploadPanel({ onUploadComplete }: UploadPanelProps) {
  const [isDragging, setIsDragging] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFile = async (file: File) => {
    const allowedTypes = ['audio/mpeg', 'audio/wav', 'audio/flac', 'audio/mp4', 'audio/ogg']
    if (!allowedTypes.some((t) => file.type.startsWith(t.split('/')[0]))) {
      setError('Please upload an audio file (MP3, WAV, FLAC, M4A, OGG)')
      return
    }

    setIsUploading(true)
    setError(null)

    try {
      const response = await api.uploadSong(file)
      onUploadComplete(response.id)
    } catch (err) {
      setError('Upload failed. Please try again.')
      console.error(err)
    } finally {
      setIsUploading(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFile(file)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }

  const handleDragLeave = () => {
    setIsDragging(false)
  }

  const handleClick = () => {
    fileInputRef.current?.click()
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleFile(file)
  }

  return (
    <div
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onClick={handleClick}
      className={`
        cursor-pointer rounded-lg border-2 border-dashed p-12 text-center transition
        ${isDragging ? 'border-primary-500 bg-primary-500/10' : 'border-slate-600 hover:border-slate-500'}
        ${isUploading ? 'pointer-events-none opacity-50' : ''}
      `}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        onChange={handleInputChange}
        className="hidden"
      />

      <div className="mb-4 text-4xl">
        {isUploading ? '⏳' : '🎵'}
      </div>

      <h2 className="mb-2 text-xl font-semibold">
        {isUploading ? 'Uploading...' : 'Upload a Song'}
      </h2>

      <p className="text-slate-400">
        Drag and drop an audio file here, or click to browse
      </p>

      <p className="mt-2 text-sm text-slate-500">
        Supports MP3, WAV, FLAC, M4A, OGG
      </p>

      {error && (
        <p className="mt-4 text-red-400">{error}</p>
      )}
    </div>
  )
}
