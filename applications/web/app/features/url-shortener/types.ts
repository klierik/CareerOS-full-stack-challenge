/** Result returned by the home route's shorten `action`. */
export type ActionResult =
  | { ok: true; code: string; shortUrl: string; reused: boolean }
  | { ok: false; error: string };
