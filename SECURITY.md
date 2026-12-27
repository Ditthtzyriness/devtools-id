# Security Policy

## Reporting a Vulnerability

Please do not open public issues for security vulnerabilities. Use GitHub's **Private vulnerability reporting** under the repository's **Security** tab (Security -> Advisories -> Report a vulnerability).

Include reproduction steps and affected endpoints. We aim to respond within 72 hours.

## Data handling

DevTools ID is designed to be stateless. However, if you self-host behind Cloudflare, Nginx, or Vercel, those platforms may keep standard access logs — configure log redaction on your own proxy if you handle sensitive payloads.
