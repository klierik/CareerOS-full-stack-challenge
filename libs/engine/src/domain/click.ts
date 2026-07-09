export interface Click {
  id: string;
  urlId: string;
  clickedAt: Date;
  referrer: string | null;
  userAgent: string | null;
}

export interface ClickInput {
  referrer?: string | null;
  userAgent?: string | null;
}
