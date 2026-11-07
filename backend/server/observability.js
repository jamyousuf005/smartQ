import { Sentry } from './instrument.js';

/**
 * Sanitizes an object by masking sensitive healthcare and authentication fields.
 * Keeps only safe identifiers like clinicId, doctorId, patientId, status, etc.
 */
export function sanitizePayload(payload) {
  if (!payload || typeof payload !== 'object') return payload;

  const sensitiveKeys = [
    'name', 'patientname', 'walkinpatientname', 'patient_name',
    'phone', 'patientphone', 'walkinpatientphone', 'patient_phone',
    'email', 'password', 'token', 'authorization', 'notes', 'secret'
  ];

  try {
    const copy = JSON.parse(JSON.stringify(payload));
    const scrub = (obj) => {
      if (!obj || typeof obj !== 'object') return;
      for (const k of Object.keys(obj)) {
        const lower = k.toLowerCase();
        if (sensitiveKeys.some(sk => lower.includes(sk))) {
          obj[k] = '[Filtered]';
        } else if (typeof obj[k] === 'object') {
          scrub(obj[k]);
        }
      }
    };
    scrub(copy);
    return copy;
  } catch (_) {
    return '[Unserializable]';
  }
}

/**
 * Wraps a Supabase RPC execution to record rich contextual errors to Sentry on failure,
 * while returning the exact result unmodified (Rule 6).
 */
export async function executeMonitoredRpc(client, rpcName, params) {
  const result = await client.rpc(rpcName, params);

  if (result.error && process.env.SENTRY_DSN) {
    Sentry.withScope((scope) => {
      scope.setTag('rpc_name', rpcName);
      if (params?.p_clinic_id) scope.setTag('clinicId', params.p_clinic_id);
      if (params?.p_doctor_id) scope.setTag('doctorId', params.p_doctor_id);

      scope.setContext('rpc_details', {
        rpc_name: rpcName,
        sanitized_params: sanitizePayload(params),
        error_code: result.error.code,
        error_details: result.error.details,
        error_hint: result.error.hint,
        error_message: result.error.message,
      });

      const rpcError = new Error(`Supabase RPC Error [${rpcName}]: ${result.error.message || 'Unknown database error'}`);
      rpcError.name = 'PostgresRpcError';
      rpcError.code = result.error.code;
      Sentry.captureException(rpcError);
    });
  }

  return result;
}

/**
 * Sets authenticated user and clinic context in Sentry scope.
 */
export function setSentryAuthContext(user, clinicId = null) {
  if (!process.env.SENTRY_DSN || !user) return;

  Sentry.setUser({ id: user.id });
  if (clinicId) {
    Sentry.setTag('clinicId', clinicId);
  }
}

