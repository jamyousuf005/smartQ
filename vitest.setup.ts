import '@testing-library/jest-dom/vitest';
import * as dotenv from 'dotenv';
import * as path from 'path';

// Load .env.local for vitest
dotenv.config({ path: path.resolve(__dirname, '.env.local') });


