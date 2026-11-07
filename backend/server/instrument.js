import * as Sentry from '@sentry/node';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure env variables are loaded before Sentry init
dotenv.config({
  path: [
    path.resolve(__dirname, '../../.env.local'),
    path.resolve(__dirname, '../.env'),
    path.resolve(__dirname, '.env')
  ]
});

const dsn = process.env.SENTRY_DSN;

// Non-breaking silent no-op if SENTRY_DSN is not configured
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV || 'development',
    release: process.env.SENTRY_RELEASE || process.env.npm_package_version || '1.0.0',
    // Rule 4: Healthcare privacy - never send default PII
    sendDefaultPii: false,
    // Rule 5: Low performance impact
    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,

    beforeSend(event, hint) {
      // 1. Scrub headers
      if (event.request?.headers) {
        delete event.request.headers.authorization;
        delete event.request.headers.cookie;
        delete event.request.headers['set-cookie'];
        delete event.request.headers['x-api-key'];
        delete event.request.headers['x-internal-secret'];
      }

      // 2. Scrub query parameters & URLs
      if (event.request?.query_string && typeof event.request.query_string === 'string') {
        event.request.query_string = event.request.query_string.replace(/(token|key|secret|auth)=[^&]+/gi, '$1=[Filtered]');
      }

      // 3. Scrub sensitive fields in request bodies (PHI & credentials)
      if (event.request?.data && typeof event.request.data === 'object') {
        const sensitiveKeys = [
          'name', 'patientname', 'walkinpatientname', 'patient_name',
          'phone', 'patientphone', 'walkinpatientphone', 'patient_phone',
          'email', 'password', 'token', 'authorization', 'notes'
        ];

        const scrubObject = (obj) => {
          if (!obj || typeof obj !== 'object') return;
          for (const key of Object.keys(obj)) {
            const lowerKey = key.toLowerCase();
            if (sensitiveKeys.some(sk => lowerKey.includes(sk))) {
              obj[key] = '[Filtered]';
            } else if (typeof obj[key] === 'object') {
              scrubObject(obj[key]);
            }
          }
        };

        try {
          // Deep clone or mutate safely
          const clonedData = JSON.parse(JSON.stringify(event.request.data));
          scrubObject(clonedData);
          event.request.data = clonedData;
        } catch (_) {
          // Fallback if parsing fails
        }
      }

      // 4. Retain only permitted IDs in user object
      if (event.user) {
        event.user = {
          id: event.user.id
        };
      }

      return event;
    }
  });

  console.log('🛡️  Sentry initialized in backend');
} else {
  // Silent no-op per Rule 2
}

export { Sentry };

