import { Form, Link, useActionData, useLoaderData, useNavigation } from "react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { Route } from "./+types/_index";
import {
  getService,
  getPublicBaseUrl,
  getMaxUrlLength,
  ensureMigrated,
  clientKey,
} from "~/lib/services.server";
import { InvalidUrlError, RateLimitError } from "@url-shortener/engine";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "~/components/ui/card";

export function meta(_: Route.MetaArgs) {
  return [
    { title: "URL Shortener" },
    { name: "description", content: "Shorten your URLs quickly and safely" },
  ];
}

type ActionResult = { ok: true; code: string; shortUrl: string } | { ok: false; error: string };

/** Expose the env-driven max URL length to the client for pre-validation. */
export function loader() {
  return { maxUrlLength: getMaxUrlLength() };
}

/**
 * Client-side URL check for instant feedback on submit. Mirrors the engine's
 * core rules (parseable, http/https, length). The server re-validates
 * authoritatively (including SSRF host blocking) — this is UX, not security.
 * `maxLength` comes from the loader (env `MAX_URL_LENGTH`), keeping client and
 * server bounded by the same value. Returns an error message, or null when valid.
 */
export function validateUrlValue(value: string, maxLength: number): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "URL is required";
  if (trimmed.length > maxLength) {
    return `URL is too long (max ${maxLength} characters)`;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return "Please enter a valid URL";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return "Only http and https URLs are allowed";
  }
  return null;
}

export async function action({ request }: Route.ActionArgs): Promise<ActionResult> {
  await ensureMigrated();
  const formData = await request.formData();
  const url = formData.get("url");
  try {
    const result = await getService().shorten({ url, clientKey: clientKey(request) });
    return { ok: true, code: result.code, shortUrl: `${getPublicBaseUrl()}/${result.code}` };
  } catch (err) {
    if (err instanceof InvalidUrlError) return { ok: false, error: err.message };
    if (err instanceof RateLimitError) return { ok: false, error: err.message };
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export default function Index() {
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const submitting = navigation.state === "submitting";
  const { maxUrlLength } = useLoaderData<typeof loader>();
  const formRef = useRef<HTMLFormElement>(null);
  const [clientError, setClientError] = useState<string | null>(null);

  useEffect(() => {
    if (actionData?.ok) {
      toast.success("Short link created");
      formRef.current?.reset();
      setClientError(null);
    } else if (actionData && !actionData.ok) {
      toast.error(actionData.error);
    }
  }, [actionData]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const input = event.currentTarget.elements.namedItem("url");
    const value = input instanceof HTMLInputElement ? input.value : "";
    const error = validateUrlValue(value, maxUrlLength);
    if (error) {
      event.preventDefault();
      setClientError(error);
      toast.error(error);
    } else {
      setClientError(null);
    }
  }

  // Client error takes precedence; otherwise show the server's error.
  const errorMessage = clientError ?? (actionData && !actionData.ok ? actionData.error : null);

  return (
    <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-xl flex-col justify-center gap-6 px-4 py-16">
      <div className="space-y-2 text-center">
        <h1 className="text-3xl font-semibold tracking-tight">URL Shortener</h1>
        <p className="text-muted-foreground">Paste a long URL and get a short, shareable link.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Shorten a URL</CardTitle>
          <CardDescription>Only http and https links are supported.</CardDescription>
        </CardHeader>
        <CardContent>
          <Form
            ref={formRef}
            method="post"
            onSubmit={handleSubmit}
            noValidate
            className="flex flex-col gap-3 sm:flex-row"
          >
            <Input
              type="text"
              inputMode="url"
              name="url"
              placeholder="https://example.com/very/long/path"
              autoComplete="url"
              aria-label="URL to shorten"
              aria-invalid={errorMessage ? true : undefined}
              aria-describedby={errorMessage ? "url-error" : undefined}
              onChange={() => setClientError(null)}
              className="flex-1"
            />
            <Button type="submit" disabled={submitting}>
              {submitting ? "Shortening…" : "Shorten"}
            </Button>
          </Form>
          {errorMessage && (
            <p id="url-error" role="alert" className="mt-3 text-sm text-destructive">
              {errorMessage}
            </p>
          )}
        </CardContent>
      </Card>

      {actionData?.ok && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Your short link</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-3">
            <a
              href={actionData.shortUrl}
              target="_blank"
              rel="noreferrer"
              className="break-all font-mono text-sm text-foreground underline underline-offset-4"
            >
              {actionData.shortUrl}
            </a>
            <CopyButton value={actionData.shortUrl} />
          </CardContent>
        </Card>
      )}

      <p className="text-center text-sm text-muted-foreground">
        <Link to="/urls" className="underline underline-offset-4">
          View all links &amp; stats
        </Link>
      </p>
    </div>
  );
}

function CopyButton({ value }: { value: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => {
        navigator.clipboard?.writeText(value);
        toast.success("Copied to clipboard");
      }}
    >
      Copy
    </Button>
  );
}
