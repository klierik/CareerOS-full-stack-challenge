import { redirect } from "react-router";
import type { Route } from "./+types/s.$code";
import { getService, ensureMigrated } from "~/lib/services.server";
import { CodeNotFoundError } from "@url-shortener/engine";

export async function loader({ params, request }: Route.LoaderArgs) {
  await ensureMigrated();
  const { code } = params;
  try {
    const url = await getService().resolve(code, {
      referrer: request.headers.get("referer"),
      userAgent: request.headers.get("user-agent"),
    });
    return redirect(url);
  } catch (err) {
    if (err instanceof CodeNotFoundError) {
      throw new Response("Not Found", { status: 404 });
    }
    throw err;
  }
}
