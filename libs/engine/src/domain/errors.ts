export class InvalidUrlError extends Error {
  constructor(message = "Invalid URL") {
    super(message);
    this.name = "InvalidUrlError";
  }
}

export class CodeNotFoundError extends Error {
  constructor(message = "Short code not found") {
    super(message);
    this.name = "CodeNotFoundError";
  }
}

export class RateLimitError extends Error {
  constructor(message = "Too many requests. Please try again shortly.") {
    super(message);
    this.name = "RateLimitError";
  }
}

export class CodeCollisionError extends Error {
  constructor(message = "Could not generate a unique short code") {
    super(message);
    this.name = "CodeCollisionError";
  }
}

/**
 * Thrown by the repository when saving a URL that already exists (unique
 * constraint on `url`). Signals a lost dedup race — the caller should re-read
 * the existing row rather than retry with a new code.
 */
export class UrlConflictError extends Error {
  constructor(message = "URL already shortened") {
    super(message);
    this.name = "UrlConflictError";
  }
}
