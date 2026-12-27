import { useState, useRef, useCallback } from 'react'
import { PitchDetector } from 'pitchy'

interface UseMicrophoneReturn {
  userPitch: number | null
  confidence: number
  isListening: boolean
  startMicrophone: () => Promise<void>
  stopMicrophone: () => void
  error: string | null
}

export function useMicrophone(): UseMicrophoneReturn {
  const [userPitch, setUserPitch] = useState<number | null>(null)
  const [confidence, setConfidence] = useState(0)
  const [isListening, setIsListening] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const audioContextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const rafIdRef = useRef<number | null>(null)

  const startMicrophone = useCallback(async () => {
    try {
      setError(null)

      // Request microphone access
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })

      mediaStreamRef.current = stream

      // Create audio context
      const audioContext = new AudioContext()
      audioContextRef.current = audioContext

      // Create analyser node
      const analyser = audioContext.createAnalyser()
      analyser.fftSize = 2048
      analyserRef.current = analyser

      // Connect microphone to analyser
      const source = audioContext.createMediaStreamSource(stream)
      source.connect(analyser)

      // Create pitch detector
      const detector = PitchDetector.forFloat32Array(analyser.fftSize)
      const buffer = new Float32Array(analyser.fftSize)

      // Start pitch detection loop
      const detectPitch = () => {
        if (!analyserRef.current || !audioContextRef.current) return

        analyserRef.current.getFloatTimeDomainData(buffer)

        const [pitch, clarity] = detector.findPitch(
          buffer,
          audioContextRef.current.sampleRate
        )

        // Only update if confidence is high enough
        if (clarity > 0.9 && pitch > 50 && pitch < 2000) {
          setUserPitch(pitch)
          setConfidence(clarity)
        } else {
          setUserPitch(null)
          setConfidence(0)
        }

        rafIdRef.current = requestAnimationFrame(detectPitch)
      }

      setIsListening(true)
      detectPitch()
    } catch (err) {
      console.error('Microphone error:', err)
      setError('Could not access microphone. Please check permissions.')
    }
  }, [])

  const stopMicrophone = useCallback(() => {
    // Stop animation frame
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current)
      rafIdRef.current = null
    }

    // Stop media stream
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop())
      mediaStreamRef.current = null
    }

    // Close audio context
    if (audioContextRef.current) {
      audioContextRef.current.close()
      audioContextRef.current = null
    }

    analyserRef.current = null
    setIsListening(false)
    setUserPitch(null)
    setConfidence(0)
  }, [])

  return {
    userPitch,
    confidence,
    isListening,
    startMicrophone,
    stopMicrophone,
    error,
  }
}
