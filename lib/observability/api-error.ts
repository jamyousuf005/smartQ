import * as Sentry from '@sentry/nextjs';

/** Capture handled API failures with route context, without attaching request bodies or PHI. */
export function captureApiError(error: unknown, route: string, method: string) {
  Sentry.withScope((scope) => {
    scope.setLevel('error');
    scope.setTag('layer', 'nextjs-api');
    scope.setTag('api_route', route);
    scope.setTag('http_method', method);
    Sentry.captureException(
      error instanceof Error ? error : new Error(String(error))
    );
  });
}
