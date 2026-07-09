import { Link } from "react-router";
import type { Route } from "./+types/urls._index";
import { getService, getPublicBaseUrl, ensureMigrated } from "~/lib/services.server";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "~/components/ui/table";
import { Badge } from "~/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "~/components/ui/card";

export function meta(_: Route.MetaArgs) {
  return [{ title: "Links & stats · URL Shortener" }];
}

export async function loader(_: Route.LoaderArgs) {
  await ensureMigrated();
  const items = await getService().list();
  return { items, baseUrl: getPublicBaseUrl() };
}

export default function UrlsIndex({ loaderData }: Route.ComponentProps) {
  const { items, baseUrl } = loaderData;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-16">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Links &amp; stats</h1>
        <Link to="/" className="text-sm text-muted-foreground underline underline-offset-4">
          ← New link
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">All shortened URLs</CardTitle>
          <CardDescription>
            {items.length} link{items.length === 1 ? "" : "s"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {items.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No links yet.{" "}
              <Link to="/" className="underline underline-offset-4">
                Create one
              </Link>
              .
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Short</TableHead>
                  <TableHead>Original</TableHead>
                  <TableHead className="text-right">Clicks</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.code}>
                    <TableCell>
                      <a
                        href={`${baseUrl}/${item.code}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-sm underline underline-offset-4"
                      >
                        /s/{item.code}
                      </a>
                    </TableCell>
                    <TableCell className="max-w-[18rem] truncate text-muted-foreground">
                      <span title={item.url}>{item.url}</span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge>{item.clickCount}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
