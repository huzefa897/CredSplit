import axios, { isAxiosError } from 'axios'

import { ApiError } from '@/shared/services/apiError'
import { noteRateLimited } from '@/shared/services/rateLimit'

// Same-origin /api/v1 by default: the Vite dev server proxies /api to Django (vite.config.ts).
// Set VITE_API_BASE_URL to call another origin (that origin must allow it through CORS).
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  timeout: 15_000,
})

// Who signs the requests. The shared client knows nothing of sign-in: the app registers the
// auth feature's adapter once at startup (main.ts), so shared/ never imports a feature.
export interface ApiAuth {
  /** The Authorization header value for the signed-in person, or null when signed out. */
  getAuthorization(): Promise<string | null>
  /** A message when this error from the auth source means the network is down, else null. */
  networkFailure(error: unknown): string | null
}

let auth: ApiAuth = {
  getAuthorization: () => Promise.resolve(null),
  networkFailure: () => null,
}

export function setApiAuth(source: ApiAuth) {
  auth = source
}

api.interceptors.request.use(async (config) => {
  const authorization = await auth.getAuthorization()

  if (authorization) {
    config.headers.Authorization = authorization
  }

  return config
})

// A 429 says how long to wait (Retry-After): remembered so automatic retries wait that long.
api.interceptors.response.use(undefined, (error: unknown) => {
  if (isAxiosError(error) && error.response?.status === 429) {
    noteRateLimited(error.response.headers['retry-after'])
  }
  return Promise.reject(error)
})

// DRF validation errors: {"field": ["message", ...]}. Keeps the first message of each field.
// A nested object's fields are named with a dot, e.g. "initialPayment.paidDate".
function fieldErrorsOf(data: unknown, prefix = ''): Record<string, string> {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return {}

  const errors: Record<string, string> = {}
  for (const [field, messages] of Object.entries(data)) {
    const first: unknown = Array.isArray(messages) ? messages[0] : messages
    if (typeof first === 'string') errors[`${prefix}${field}`] = first
    else if (!prefix) Object.assign(errors, fieldErrorsOf(messages, `${field}.`))
  }
  return errors
}

// GET a path and validate the answer: `parse` turns the response body into an app type, or throws
// an ApiError('invalid-response'). Every failure, from the request or the parser, is an ApiError,
// so a service is one line and a malformed answer is never half-used.
export async function apiGet<T>(path: string, parse: (data: unknown) => T): Promise<T> {
  let data: unknown

  try {
    data = (await api.get(path)).data
  } catch (error) {
    throw toApiError(error)
  }

  return parse(data)
}

// POST, PUT, PATCH or DELETE a path and validate the answer like apiGet does. A 204 has no body:
// pass a `parse` that ignores it.
export async function apiSend<T>(
  method: 'post' | 'put' | 'patch' | 'delete',
  path: string,
  body: unknown,
  parse: (data: unknown) => T,
): Promise<T> {
  let data: unknown

  try {
    data = (await api.request({ method, url: path, data: body })).data
  } catch (error) {
    throw toApiError(error)
  }

  return parse(data)
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  const networkMessage = auth.networkFailure(error)
  if (networkMessage !== null) return new ApiError('network', networkMessage)
  if (!isAxiosError(error)) {
    return new ApiError('unknown', error instanceof Error ? error.message : String(error))
  }

  const status = error.response?.status
  const data: unknown = error.response?.data
  const code =
    typeof data === 'object' && data !== null && 'code' in data && typeof data.code === 'string'
      ? data.code
      : null

  if (status === undefined) return new ApiError('network', error.message)
  if (status === 400)
    return new ApiError('invalid-request', error.message, code, fieldErrorsOf(data))
  if (status === 401) return new ApiError('unauthorized', error.message, code)
  if (status === 403) return new ApiError('forbidden', error.message, code)
  if (status === 404) return new ApiError('not-found', error.message, code)
  if (status === 409) {
    const details = typeof data === 'object' && data !== null && !Array.isArray(data) ? data : {}
    return new ApiError('conflict', error.message, code, {}, details as Record<string, unknown>)
  }
  if (status === 429) return new ApiError('rate-limited', error.message, code)
  if (status >= 500) return new ApiError('unavailable', error.message, code)
  return new ApiError('unknown', error.message, code)
}
