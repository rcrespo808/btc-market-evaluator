# Security Policy

## Supported versions

| Version | Supported |
|---------|-----------|
| 0.1.x   | Yes       |

## Reporting a vulnerability

Please report security issues privately via GitHub Security Advisories on this repository, or email the maintainers listed in the repository profile.

Do **not** open a public issue for vulnerabilities that could expose data or enable abuse of the public API.

Include:

- Description and impact
- Reproduction steps
- Affected commit / version
- Suggested remediation if known

We aim to acknowledge reports within 7 days.

## Scope notes

v0.1 uses public Binance market data only and does not store user exchange credentials. Still apply:

- Input validation and rate limits on the API
- No service-role or database credentials in the browser
- Secret scanning / Dependabot enabled
- Avoid logging PII

## Secret scanning

Enable GitHub secret scanning and push protection on forks. Never commit `.env` files.
