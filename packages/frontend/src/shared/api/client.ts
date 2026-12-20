import { fetchAuthSession } from 'aws-amplify/auth';
import {
  ErrorCode,
  type ApiErrorResponse,
  type ApiResponse,
} from '@shuttle-connect/types';
import { CONFIG } from '../config';

/**
 * Thrown by apiRequest() whenever the backend responds with { success: false, error }.
 * Carries the structured fields from ApiErrorResponse['error'] -- callers should branch on
 * `.code` (compare against the ErrorCode enum), not parse `.message` as a string.
 */
export class ApiError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(error: ApiErrorResponse['error']) {
    super(error.message);
    this.name = 'ApiError';
    this.code = error.code;
    this.statusCode = error.statusCode;
  }
}

// Amplify owns token storage and refreshes an expired token before handing it over.
async function getIdToken(): Promise<string | undefined> {
  try {
    const { tokens } = await fetchAuthSession();
    return tokens?.idToken?.toString();
  } catch {
    return undefined; // signed out, or the session can no longer be refreshed
  }
}

// GlobalExceptionFilter wraps every response our own server sends, but API Gateway's own errors
// (its stage-level throttle -- see infra/api.ts's defaultRouteSettings -- plus 503s/timeouts)
// never reach that filter at all: they come back as a bare `{ "message": "..." }`, or nothing
// parseable. Narrows to the real envelope so apiRequest doesn't crash on `body.error` being
// undefined for one of these.
function isApiResponse(body: unknown): body is ApiResponse<unknown> {
  return typeof body === 'object' && body !== null && 'success' in body;
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const token = await getIdToken();
  // A FormData body (multipart uploads) must NOT get an explicit Content-Type -- fetch sets one
  // itself, including the multipart boundary, only when none is already set.
  const isFormData = init?.body instanceof FormData;
  const response = await fetch(`${CONFIG.apiUrl}${path}`, {
    ...init,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }

  if (!isApiResponse(body)) {
    const rawMessage =
      body &&
      typeof body === 'object' &&
      'message' in body &&
      typeof body.message === 'string'
        ? body.message
        : undefined;
    throw new ApiError({
      code:
        response.status === 429
          ? ErrorCode.RATE_LIMITED
          : ErrorCode.SERVER_ERROR,
      statusCode: response.status,
      message: rawMessage ?? `Request failed with status ${response.status}`,
    });
  }

  if (!body.success) {
    // TODO: Check unauthorized code
    // if (body.error.code === ErrorCode.UNAUTHORIZED) {
    // }
    throw new ApiError(body.error);
  }

  return body.data as T;
}
