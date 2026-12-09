import { createStore, del, get, set } from 'idb-keyval'
import type { UserDto } from '@/api/types'

/**
 * Dónde vive cada cosa:
 * - Access token (15 min): SOLO en memoria. Si alguien inyecta JS no lo encuentra en storage,
 *   y al recargar se pide uno nuevo con el refresh.
 * - Refresh token (5 días deslizantes): IndexedDB, compartido entre pestañas y sobrevive al cierre
 *   de la app instalada en el celular.
 * - Usuario: copia en IndexedDB para poder mostrar la app sin señal (preventista en la calle).
 */
const authDb = createStore('chiple-auth', 'session')
const REFRESH_KEY = 'refreshToken'
const USER_KEY = 'user'

let accessToken: string | null = null
let accessTokenExpiresAt = 0

export const tokenStore = {
  getAccessToken: () => accessToken,

  /** true si no hay access token o vence en menos de 15 s. */
  isAccessTokenStale: () => !accessToken || Date.now() > accessTokenExpiresAt - 15_000,

  setAccessToken(token: string, expiresAt: string) {
    accessToken = token
    accessTokenExpiresAt = Date.parse(expiresAt)
  },

  getRefreshToken: () => get<string>(REFRESH_KEY, authDb),
  setRefreshToken: (token: string) => set(REFRESH_KEY, token, authDb),

  getCachedUser: () => get<UserDto>(USER_KEY, authDb),
  setCachedUser: (user: UserDto) => set(USER_KEY, user, authDb),

  async clear() {
    accessToken = null
    accessTokenExpiresAt = 0
    await Promise.all([del(REFRESH_KEY, authDb), del(USER_KEY, authDb)])
  },
}
