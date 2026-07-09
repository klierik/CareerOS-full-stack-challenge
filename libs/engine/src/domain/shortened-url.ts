export interface ShortenedUrl {
  id: string;
  code: string;
  url: string;
  createdAt: Date;
}

export interface UrlWithStats {
  code: string;
  url: string;
  clickCount: number;
  createdAt: Date;
}
