import { useEffect, useState } from 'react'
import { engineStatus, onEngineStatus } from '@/engine/api'

export type EngineStatus = ReturnType<typeof engineStatus>

/** Subscribe to the engine's model-loading status for status bars and banners. */
export function useEngineStatus(): EngineStatus {
  const [status, setStatus] = useState<EngineStatus>(() => engineStatus())
  useEffect(() => onEngineStatus(setStatus), [])
  return status
}

/** The model reports progress either as 0..1 or as 0..100 depending on the stage. */
export function statusPercent(progress: number): number {
  const value = progress <= 1 ? progress * 100 : progress
  return Math.min(100, Math.max(0, value))
}
