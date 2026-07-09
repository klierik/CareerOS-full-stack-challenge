import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "~/components/ui/card";

/** Displays a short link with a copy-to-clipboard action. When `reused` is true
 *  the URL already existed and the pre-existing link is shown. */
export function ShortLinkResult({
  shortUrl,
  reused = false,
}: {
  shortUrl: string;
  reused?: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {reused ? "Existing short link" : "Your short link"}
        </CardTitle>
        {reused && (
          <p className="text-sm text-muted-foreground">
            This URL was shortened before — here’s the existing link.
          </p>
        )}
      </CardHeader>
      <CardContent className="flex items-center justify-between gap-3">
        <a
          href={shortUrl}
          target="_blank"
          rel="noreferrer"
          className="break-all font-mono text-sm text-foreground underline underline-offset-4"
        >
          {shortUrl}
        </a>
        <CopyButton value={shortUrl} />
      </CardContent>
    </Card>
  );
}

function CopyButton({ value }: { value: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        try {
          if (!navigator.clipboard) throw new Error("Clipboard API unavailable");
          await navigator.clipboard.writeText(value);
          toast.success("Copied to clipboard");
        } catch {
          // Clipboard can fail in non-secure contexts / older browsers — don't
          // claim success we didn't achieve.
          toast.error("Couldn't copy — select and copy the link manually");
        }
      }}
    >
      Copy
    </Button>
  );
}
