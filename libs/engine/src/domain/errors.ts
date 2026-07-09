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
