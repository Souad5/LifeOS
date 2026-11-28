import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

function Centered({ code, title, children }: { code: string; title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-[60dvh] w-full max-w-md flex-col items-center justify-center gap-3 px-4 py-16 text-center">
      <p className="text-6xl font-semibold tracking-tight text-muted-foreground" aria-hidden>
        {code}
      </p>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children}
    </main>
  );
}

export function NotFoundPage() {
  return (
    <Centered code="404" title="Page not found">
      <p className="text-sm text-muted-foreground">That page doesn't exist or may have moved.</p>
      <p className="sr-only">Error 404</p>
      <Button asChild className="mt-2">
        <Link to="/dashboard">Go to Dashboard</Link>
      </Button>
    </Centered>
  );
}

/** Shown by the error boundary. Never prints the underlying error: those details can be sensitive. */
export function ErrorPage({ onRetry }: { onRetry?: () => void }) {
  return (
    <Centered code="Oops" title="Something went wrong">
      <p className="text-sm text-muted-foreground">
        An unexpected error occurred. Your data is safe. Try again, or reload the page.
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {onRetry && (
          <Button variant="raised" onClick={onRetry}>
            Try again
          </Button>
        )}
        <Button variant="outline" onClick={() => window.location.reload()}>
          Reload page
        </Button>
      </div>
    </Centered>
  );
}
