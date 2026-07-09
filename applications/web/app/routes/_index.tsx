import { Link, useActionData, useLoaderData, useNavigation } from "react-router";
import { useEffect, useState } from "react";
import type { Route } from "./+types/_index";
import {
  getService,
  getPublicBaseUrl,
  getMaxUrlLength,
  ensureMigrated,
  clientKey,
} from "~/lib/services.server";
import { InvalidUrlError, RateLimitError } from "@url-shortener/engine";
import { ShortenForm, type ActionResult } from "~/features/url-shortener/shorten-form";
import { ShortLinkResult } from "~/features/url-shortener/short-link-result";

export function meta(_: Route.MetaArgs) {
  return [
    { title: "URL Shortener" },
    { name: "description", content: "Shorten your URLs quickly and safely" },
  ];
}

/** Expose the env-driven max URL length to the client for pre-validation. */
export function loader() {
  return { maxUrlLength: getMaxUrlLength() };
}

export async function action({ request }: Route.ActionArgs): Promise<ActionResult> {
  await ensureMigrated();
  const formData = await request.formData();
  const url = formData.get("url");
  try {
    const result = await getService().shorten({ url, clientKey: clientKey(request) });
    return {
      ok: true,
      code: result.code,
      shortUrl: `${getPublicBaseUrl()}/${result.code}`,
      reused: result.reused,
    };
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

  // Show the result only for the latest successful submit. A client-blocked or
  // edited resubmit sets `dirty`, hiding the stale card so it can't linger next
  // to a fresh validation error.
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (actionData?.ok) setDirty(false);
  }, [actionData]);

  return (
    <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-xl flex-col justify-center gap-6 px-4 py-16">
      <div className="space-y-2 text-center">
        <h1 className="text-3xl font-semibold tracking-tight">URL Shortener</h1>
        <p className="text-muted-foreground">Paste a long URL and get a short, shareable link.</p>
      </div>

      <ShortenForm
        maxUrlLength={maxUrlLength}
        submitting={submitting}
        result={actionData}
        onDirty={() => setDirty(true)}
      />

      {actionData?.ok && !dirty && (
        <ShortLinkResult shortUrl={actionData.shortUrl} reused={actionData.reused} />
      )}

      <p className="text-center text-sm text-muted-foreground">
        <Link to="/urls" className="underline underline-offset-4">
          View all links &amp; stats
        </Link>
      </p>
    </div>
  );
}
