import { Link } from "react-router";
import { LinkIcon } from "lucide-react";

export function SiteHeader() {
  return (
    <header className="-mb-px border-b border-border">
      <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4">
        <Link to="/" className="flex items-center gap-2 font-semibold">
          <LinkIcon className="size-4" />
          Shortly
        </Link>
        <nav className="flex items-center gap-4 text-sm text-muted-foreground">
          <Link to="/" className="hover:text-foreground">
            Home
          </Link>
          <Link to="/urls" className="hover:text-foreground">
            Links
          </Link>
        </nav>
      </div>
    </header>
  );
}
