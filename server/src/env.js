/**
 * Loads server/.env no matter which directory the process was started from.
 * Must be imported before any module that reads process.env at load time.
 * Existing environment variables (Render, Railway, Docker) always win.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../.env') });
