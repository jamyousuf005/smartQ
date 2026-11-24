import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Match Next.js's local source, independently of the server's working directory.
// Deployment environment variables retain precedence over the local file.
dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env.local') });
