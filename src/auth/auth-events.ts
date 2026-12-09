import type { UserDto } from '@/api/types'

/**
 * Eventos de sesión entre el cliente HTTP (fuera de React) y el AuthProvider.
 * Además se replican a las otras pestañas con BroadcastChannel: si cerrás sesión en una,
 * se cierra en todas.
 */
export type SessionEndReason = 'logout' | 'session_expired' | 'session_revoked' | 'invalid_refresh_token' | 'user_inactive' | 'no_session'

type AuthEvent =
  | { type: 'session-ended'; reason: SessionEndReason }
  | { type: 'user-updated'; user: UserDto }

type Listener = (event: AuthEvent) => void

const listeners = new Set<Listener>()
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('chiple-auth') : null

channel?.addEventListener('message', (message: MessageEvent<AuthEvent>) => {
  // Desde otra pestaña solo nos interesa el cierre de sesión.
  if (message.data?.type === 'session-ended') listeners.forEach((l) => l(message.data))
})

export const authEvents = {
  subscribe(listener: Listener) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },

  emit(event: AuthEvent, { broadcast = false }: { broadcast?: boolean } = {}) {
    listeners.forEach((l) => l(event))
    if (broadcast) channel?.postMessage(event)
  },
}
