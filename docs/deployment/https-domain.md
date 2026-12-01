# Custom domain and HTTPS with Let's Encrypt

This is the single supported repository TLS path. The current Azure IP demo remains
HTTP until a real domain is configured; configuration readiness is not live HTTPS.

## Preconditions

1. Point the domain's A/AAAA record to the host and wait for public DNS resolution.
2. Allow inbound TCP 80 and 443. Stop any existing service occupying port 80.
3. Set `DOMAIN` and `LETSENCRYPT_EMAIL` in the host's uncommitted `.env.production`.
4. Set `ASSUREAI_PUBLIC_ORIGIN=https://<domain>`,
   `ASSUREAI_CORS_ORIGINS` implicitly through that origin,
   `ASSUREAI_HTTPS_ENABLED=true`, `ASSUREAI_SECURE_COOKIES=true`, and
   `HTTPS_ENABLED=true`.
5. For OIDC, register the exact HTTPS origin/redirect URI with the provider. The
   issuer, audience, and JWKS values remain backend-only.

The default proxy trust list is Docker's private bridge pool, `172.16.0.0/12`. The API
has no host-published port, so forwarded headers can arrive only through another
container on a private Compose network. Do not use `*`. If Docker uses a custom private
pool, set `ASSUREAI_FORWARDED_ALLOW_IPS` to that narrower CIDR.

## Bootstrap the certificate

With the normal gateway stopped, obtain the first certificate:

```bash
docker compose --env-file .env.production \
  -f docker-compose.prod.yml -f docker-compose.https.yml \
  --profile tls-bootstrap run --rm --service-ports certbot-bootstrap
```

Then start the TLS deployment:

```bash
docker compose --env-file .env.production \
  -f docker-compose.prod.yml -f docker-compose.https.yml up -d --build
```

Renew from cron/systemd and reload Nginx after success:

```bash
docker compose --env-file .env.production \
  -f docker-compose.prod.yml -f docker-compose.https.yml \
  --profile tls-renewal run --rm certbot-renew
docker compose --env-file .env.production \
  -f docker-compose.prod.yml -f docker-compose.https.yml exec gateway nginx -s reload
```

## Acceptance

Do not report HTTPS live until all pass: public DNS resolves; the browser/curl validates
the certificate chain and hostname; `https://<domain>/`, `/health`, and `/ready` succeed;
HTTP redirects to the identical HTTPS path; HSTS is present only on HTTPS; the session
cookie is Secure/HttpOnly/SameSite=Lax; credentialed CORS allows only the HTTPS origin;
authentication and logout work; and `X-Forwarded-Proto` produces HTTPS share URLs.

Rollback by removing the HTTPS overlay and returning the origin/cookie/HSTS settings to
the internally approved HTTP demo values. Never leave secure cookies enabled on HTTP,
because login will appear broken.
