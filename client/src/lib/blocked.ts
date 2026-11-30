/** Thrown when moderation refuses to publish a message. */
export class BlockedError extends Error {
  blocked = true as const;
  constructor(message: string) {
    super(message);
    this.name = 'BlockedError';
  }
}

export function isBlocked(err: unknown): err is BlockedError {
  return Boolean(err && typeof err === 'object' && (err as { blocked?: boolean }).blocked === true);
}
