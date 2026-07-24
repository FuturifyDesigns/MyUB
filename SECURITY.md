# MyUB Security

MyUB is a static web client that talks to a managed backend API (Supabase).  
Client-side controls reduce risk; **authoritative enforcement is server-side** (RLS, Auth rate limits, authenticated APIs).

## Frontend controls in this repo

| Control | Status |
|---------|--------|
| Remember Me | Email only — never stores passwords |
| Auth abuse locks | Client burst + lockout on login / signup / reset |
| XSS helpers | `escapeHtml`, `sanitizeUrl`, `safeSetHTML`; avoid user data in `onclick` |
| Admin UI gate | Prefers `profiles.is_admin` (must also be enforced in RLS) |
| HTTP headers | `_headers` — HSTS, CSP, nosniff, frame deny, referrer, permissions |
| Meta fallbacks | Injected early by `myub-security.js` (CSP + referrer when edge headers are unavailable) |
| SRI | Third-party scripts/styles use integrity hashes where pinned |
| security.txt | `/.well-known/security.txt` |
| Custom 404 | `404.html` + `_redirects` |
| Debug tools | Production stubs / noindex |
| Sitemap / robots | Public legal/marketing pages only; internal tools disallowed |

## Required backend / edge configuration

1. Run `supabase-security.sql` and enable RLS on all tables.
2. Enable Auth email confirmation and Auth rate limits.
3. Set `profiles.is_admin = true` for operator accounts only.
4. Require bearer JWT + rate limits on push and upload APIs.
5. Serve the site only over HTTPS on `www.myub.online` (HSTS preload when ready).
6. Front the site with your CDN/DNS so origin hosting details are not exposed in public DNS or TLS.
7. Map first-party API hostnames (required for production):
   - `push.myub.online` → push notification relay
   - `uploads.myub.online` → upload/presign relay
   - `files.myub.online` → public object storage
8. Ensure the edge layer emits every header defined in `_headers` on HTML responses. Meta tags cannot set HSTS, Permissions-Policy, or X-Frame-Options.
9. Use privacy-protected WHOIS. Prefer proxied/ALIAS DNS so vendor hostnames do not appear in public records. Strip or overwrite `Server` / `Via` disclosure headers at the edge when possible.

## Reporting

See `/.well-known/security.txt` or email `security@myub.online`.
