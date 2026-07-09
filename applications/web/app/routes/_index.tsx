import { Form, Link, useActionData, useNavigation } from "react-router";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { Route } from "./+types/_index";
import { getService, getPublicBaseUrl, ensureMigrated, clientKey } from "~/lib/services.server";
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
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (actionData?.ok) {
      toast.success("Short link created");
      formRef.current?.reset();
    } else if (actionData && !actionData.ok) {
      toast.error(actionData.error);
    }
  }, [actionData]);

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
          <Form ref={formRef} method="post" className="flex flex-col gap-3 sm:flex-row">
            <Input
              type="url"
              name="url"
              placeholder="https://example.com/very/long/path"
              required
              aria-label="URL to shorten"
              className="flex-1"
            />
            <Button type="submit" disabled={submitting}>
              {submitting ? "Shortening…" : "Shorten"}
            </Button>
          </Form>
          {actionData && !actionData.ok && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {actionData.error}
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
