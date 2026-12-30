import { NextResponse, type NextRequest } from 'next/server';
import { canonicalBrowserLocation } from './lib/browser-origin';
import { langCookie, langHeader, pathHeader, splitLangPath } from './lib/lang';

export function middleware(request: NextRequest) {
  const location = canonicalBrowserLocation(request, {
    TRACE_DEPLOYMENT_ENV: process.env.TRACE_DEPLOYMENT_ENV,
    TRACE_PUBLIC_URL: process.env.TRACE_PUBLIC_URL,
  });
  if (location) return NextResponse.redirect(location, 307);

  // `/fa/...` and `/en/...` are the shareable addresses; the pages themselves have one path.
  const headers = new Headers(request.headers);
  headers.set(pathHeader, request.nextUrl.pathname + request.nextUrl.search);
  const split = splitLangPath(request.nextUrl.pathname);
  if (!split) return NextResponse.next({ request: { headers } });
  headers.set(langHeader, split.lang);
  const url = request.nextUrl.clone();
  url.pathname = split.path;
  const response = NextResponse.rewrite(url, { request: { headers } });
  response.cookies.set(langCookie, split.lang, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  });
  return response;
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|fonts/).*)'] };
