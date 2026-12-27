import axios from 'axios'
import type { SongMetadata, SongUploadResponse } from '../types/song'

const client = axios.create({
  baseURL: '/api',
})

export const api = {
  async uploadSong(file: File): Promise<SongUploadResponse> {
    const formData = new FormData()
    formData.append('file', file)
    const { data } = await client.post<SongUploadResponse>('/songs/upload', formData)
    return data
  },

  async getSong(songId: string): Promise<SongMetadata> {
    const { data } = await client.get<SongMetadata>(`/songs/${songId}`)
    return data
  },

  async listSongs(): Promise<SongMetadata[]> {
    const { data } = await client.get<SongMetadata[]>('/songs/')
    return data
  },

  async deleteSong(songId: string): Promise<void> {
    await client.delete(`/songs/${songId}`)
  },
}
