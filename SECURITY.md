# Aethex Flow — Security Baseline (r3)

Implemented controls in this release candidate:
- AI entitlement stored in a Secure, HttpOnly, SameSite=Strict cookie for browsers.
- Legacy browser entitlement token is removed from localStorage.
- Owner password and owner-session HMAC use separate secrets.
- Guest/public AI cannot silently fall back to other configured paid providers.
- Sensitive-looking secrets are blocked from cloud AI routing unless explicitly overridden per message.
- Public URL tools reject localhost/private/special-use IP ranges and re-check redirect destinations.
- Content Security Policy, HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy and COOP headers are configured.
- Private owner routes are noindex + no-store and guarded server-side.
- Production build fails closed if required secrets/configuration are absent.
- Static secret-shape scan and security regression tests run in the release QA gate.

Known boundary:
- CSP still permits inline script/style because the recovered static site contains inline code. Removing `unsafe-inline` safely requires a dedicated nonce/hash/refactor pass and browser regression testing.
- No claim is made that platform/WAF rate limiting is active until verified on the actual Netlify production project. Guest AI therefore defaults OFF.
- DNS preflight materially reduces SSRF exposure, but high-assurance anti-DNS-rebinding for arbitrary URL fetches should eventually use a controlled outbound fetch service/resolver.
