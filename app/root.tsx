import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";
import type { Route } from "./+types/root";
import { Toaster } from "~/components/ui/toast";
import { TooltipProvider } from "~/components/ui/tooltip";
import { Button } from "~/components/ui/button";
import { ArrowLeftIcon, ShieldAlertIcon } from "lucide-react";
import geistLatinWoff2 from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import "./app.css";

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem("color-scheme");var m=document.querySelector('meta[name="color-scheme"]');if(m){m.content=(s==="light"||s==="dark")?s:"light dark";}var isDark=s==="dark"||((!s||s==="light dark")&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",isDark);}catch(e){}})();`;

export const links: Route.LinksFunction = () => [
  {
    rel: "preload",
    href: geistLatinWoff2,
    as: "font",
    type: "font/woff2",
    crossOrigin: "anonymous",
  },
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
  { rel: "icon", href: "/favicon.ico", sizes: "any" },
  { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
  { rel: "manifest", href: "/site.webmanifest" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="light dark" />
        <meta name="theme-color" content="#0E786E" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#0F1920" media="(prefers-color-scheme: dark)" />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <Meta />
        <Links />
      </head>
      <body>
        <TooltipProvider>
          <Toaster>{children}</Toaster>
        </TooltipProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title = "Terjadi Kesalahan";
  let details = "Maaf, terjadi gangguan yang tidak terduga. Silakan coba lagi.";
  let statusCode: number | null = null;
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    statusCode = error.status;
    if (error.status === 404) {
      title = "Halaman Tidak Ditemukan";
      details = "Alamat halaman yang Anda tuju tidak tersedia atau sudah dipindahkan.";
    } else if (error.status === 403) {
      title = "Akses Ditolak";
      details =
        typeof error.data === "string"
          ? error.data
          : "Anda tidak memiliki izin untuk membuka halaman ini.";
    } else {
      title = `Kesalahan ${error.status}`;
      details =
        typeof error.data === "string" ? error.data : error.statusText || details;
    }
  } else if (import.meta.env.DEV && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-6 p-6 text-center">
      <title>{`${title} — Falah ASN`}</title>
      <meta name="robots" content="noindex, nofollow" />
      <div className="flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
        <ShieldAlertIcon className="size-7" />
      </div>
      <div className="flex flex-col gap-2">
        {statusCode && (
          <p className="text-sm font-medium tracking-wider text-muted-foreground tabular-nums">
            KODE {statusCode}
          </p>
        )}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{details}</p>
      </div>
      <Button render={<Link to="/" />} nativeButton={false}>
        <ArrowLeftIcon data-icon="inline-start" />
        Kembali ke Beranda
      </Button>
      {stack && (
        <pre className="w-full overflow-x-auto rounded-lg border bg-muted p-4 text-left text-xs">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
}
