import { ApiError } from './remote';

export function toMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message || 'Something went wrong.';
  return 'Something went wrong.';
}
