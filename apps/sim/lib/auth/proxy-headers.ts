import { createLogger } from '@sim/logger'
import type { NextRequest } from 'next/server'
import type { ReadonlyHeaders } from 'next/dist/server/web/spec-extension/adapters/headers'
import type { Socket } from 'socket.io'
import { env } from '@/lib/core/config/env'
import { isProxyAuthEnabled } from '@/lib/core/config/feature-flags'

const logger = createLogger('ProxyAuth')

/**
 * Headers injected by OAuth2-proxy after validating the Keycloak JWT.
 */
export const PROXY_HEADERS = {
  USER_ID: 'x-user-id',
  WORKSPACE_ID: 'x-workspace-id',
  TENANT_ID: 'x-tenant-id',
  USER_EMAIL: 'x-user-email',
  USER_NAME: 'x-user-name',
  SECRET: 'x-proxy-auth-secret',
} as const

/**
 * Context extracted from proxy headers.
 */
export interface ProxyAuthContext {
  userId: string
  workspaceId?: string
  tenantId?: string
  userEmail?: string
  userName?: string
}

/**
 * Checks whether the incoming request carries valid proxy auth headers.
 * Returns true only when proxy auth is enabled AND the required X-User-Id header is present.
 */
export function isProxyAuthRequest(request: NextRequest): boolean {
  if (!isProxyAuthEnabled) return false
  return !!request.headers.get(PROXY_HEADERS.USER_ID)
}

/**
 * Checks whether a Socket.IO handshake carries valid proxy auth headers.
 */
export function isProxyAuthSocket(socket: Socket): boolean {
  if (!isProxyAuthEnabled) return false
  return !!socket.handshake.headers[PROXY_HEADERS.USER_ID]
}

/**
 * Validates the optional shared secret between OAuth2-proxy and Sim.
 * If PROXY_AUTH_SECRET is not configured, validation is skipped (open trust).
 */
function validateSecret(headerSecret: string | null): boolean {
  const expectedSecret = env.PROXY_AUTH_SECRET
  if (!expectedSecret) return true
  if (!headerSecret) {
    logger.warn('Proxy auth secret required but not provided in request')
    return false
  }
  return headerSecret === expectedSecret
}

/**
 * Extracts proxy auth context from a NextRequest.
 * Returns null if proxy auth is disabled, headers are missing, or secret validation fails.
 */
export function getProxyAuthContext(request: NextRequest): ProxyAuthContext | null {
  if (!isProxyAuthEnabled) return null

  const userId = request.headers.get(PROXY_HEADERS.USER_ID)
  if (!userId) return null

  const secret = request.headers.get(PROXY_HEADERS.SECRET)
  if (!validateSecret(secret)) return null

  const context: ProxyAuthContext = {
    userId,
    workspaceId: request.headers.get(PROXY_HEADERS.WORKSPACE_ID) ?? undefined,
    tenantId: request.headers.get(PROXY_HEADERS.TENANT_ID) ?? undefined,
    userEmail: request.headers.get(PROXY_HEADERS.USER_EMAIL) ?? undefined,
    userName: request.headers.get(PROXY_HEADERS.USER_NAME) ?? undefined,
  }

  logger.debug('Proxy auth context resolved', {
    userId: context.userId,
    workspaceId: context.workspaceId,
    tenantId: context.tenantId,
  })

  return context
}

/**
 * Extracts proxy auth context from a Socket.IO handshake.
 * Returns null if proxy auth is disabled, headers are missing, or secret validation fails.
 */
export function getProxyAuthContextFromSocket(socket: Socket): ProxyAuthContext | null {
  if (!isProxyAuthEnabled) return null

  const headers = socket.handshake.headers
  const userId = headers[PROXY_HEADERS.USER_ID] as string | undefined
  if (!userId) return null

  const secret = (headers[PROXY_HEADERS.SECRET] as string | undefined) ?? null
  if (!validateSecret(secret)) return null

  return {
    userId,
    workspaceId: (headers[PROXY_HEADERS.WORKSPACE_ID] as string | undefined) ?? undefined,
    tenantId: (headers[PROXY_HEADERS.TENANT_ID] as string | undefined) ?? undefined,
    userEmail: (headers[PROXY_HEADERS.USER_EMAIL] as string | undefined) ?? undefined,
    userName: (headers[PROXY_HEADERS.USER_NAME] as string | undefined) ?? undefined,
  }
}

/**
 * Creates a session object from proxy headers (for use in getSession()).
 * Accepts ReadonlyHeaders from Next.js `headers()` function.
 * Returns null if proxy auth is disabled or required headers are missing.
 */
export function createProxySession(hdrs: ReadonlyHeaders) {
  if (!isProxyAuthEnabled) return null

  const userId = hdrs.get(PROXY_HEADERS.USER_ID)
  if (!userId) return null

  const secret = hdrs.get(PROXY_HEADERS.SECRET)
  if (!validateSecret(secret)) return null

  const now = new Date()
  const email = hdrs.get(PROXY_HEADERS.USER_EMAIL) ?? `${userId}@proxy.local`
  const name = hdrs.get(PROXY_HEADERS.USER_NAME) ?? email

  logger.debug('Creating proxy session', { userId, email })

  return {
    user: {
      id: userId,
      name,
      email,
      emailVerified: true,
      image: null,
      createdAt: now,
      updatedAt: now,
    },
    session: {
      id: `proxy-session-${userId}`,
      userId,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      createdAt: now,
      updatedAt: now,
      token: 'proxy-token',
      ipAddress: null,
      userAgent: null,
      activeOrganizationId: hdrs.get(PROXY_HEADERS.WORKSPACE_ID) ?? undefined,
    },
  }
}

