import { Form } from "react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "~/components/ui/card";
import type { ActionResult } from "./types";
import { validateUrlValue } from "./validate-url";

/**
 * The "shorten a URL" form card. Owns client-side validation and surfaces both
 * client and server errors in a single `role="alert"`. `result` is the action's
 * outcome, used to toast + reset on success and to show the server error.
 */
export function ShortenForm({
  maxUrlLength,
  submitting,
  result,
  onDirty,
}: {
  maxUrlLength: number;
  submitting: boolean;
  result?: ActionResult;
  /** Called when the user edits the field or (re)submits — lets the parent
   *  hide a stale previous result so it doesn't linger next to a new error. */
  onDirty?: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [clientError, setClientError] = useState<string | null>(null);

  useEffect(() => {
    if (result?.ok) {
      if (result.reused) {
        toast.info("This URL was already shortened — showing the existing link");
      } else {
        toast.success("Short link created");
      }
      formRef.current?.reset();
      setClientError(null);
    } else if (result && !result.ok) {
      toast.error(result.error);
    }
  }, [result]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    onDirty?.();
    const input = event.currentTarget.elements.namedItem("url");
    const value = input instanceof HTMLInputElement ? input.value : "";
    const error = validateUrlValue(value, maxUrlLength);
    if (error) {
      event.preventDefault();
      setClientError(error);
    } else {
      setClientError(null);
    }
  }

  // Client error takes precedence; otherwise show the server's error.
  const errorMessage = clientError ?? (result && !result.ok ? result.error : null);

  return (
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
            onChange={() => {
              setClientError(null);
              onDirty?.();
            }}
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
  );
}
