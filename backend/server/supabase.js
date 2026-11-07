import { createClient } from '@supabase/supabase-js';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { setSentryAuthContext } from './observability.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({
  path: [
    path.resolve(__dirname, '../../.env.local'),
    path.resolve(__dirname, '../.env'),
    path.resolve(__dirname, '.env')
  ]
});

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
const supabaseServiceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
  console.warn('⚠️ Supabase environment variables are missing in server environment.');
}

export const createAdminClient = () => {
  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    }
  });
};

export const createAuthClient = (token) => {
  return createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`
      }
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    }
  });
};

// Middleware to strictly enforce authentication (fails closed)
export const requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, error: 'Unauthorized: Missing or invalid authorization token' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const supabase = createAuthClient(token);
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (error || !user) {
      console.error('requireAuth error:', error);
      return res.status(401).json({ success: false, error: 'Unauthorized: Invalid token' });
    }

    req.user = user;
    req.supabase = supabase;
    setSentryAuthContext(user);
    next();
  } catch (err) {
    return res.status(401).json({ success: false, error: 'Unauthorized: Authentication failed' });
  }
};

// Optional auth middleware for routes where authentication enhances data but is not required
export const optionalAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }

  const token = authHeader.split(' ')[1];
  try {
    const supabase = createAuthClient(token);
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (error || !user) {
      req.user = null;
    } else {
      req.user = user;
      req.supabase = supabase;
    }
  } catch (err) {
    req.user = null;
  }
  next();
};

// Middleware to enforce admin role and attach profile (fails closed)
export const requireAdmin = async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Unauthorized: Authentication required' });
  }

  try {
    const queryClient = createAdminClient();
    const { data: profile, error } = await queryClient
      .from('profiles')
      .select('clinic_id, role')
      .eq('id', req.user.id)
      .single();

    if (error || !profile || profile.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Unauthorized: Only clinic administrators have access' });
    }

    req.profile = profile;
    setSentryAuthContext(req.user, profile.clinic_id);
    next();
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Internal authorization error' });
  }
};

