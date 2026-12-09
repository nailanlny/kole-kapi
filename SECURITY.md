# Security policy

Kole-Kapi stores API collections for teams, so security reports are taken seriously.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Report it privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Include:

- what the problem is and where it is (file, page, or request),
- the steps to reproduce it,
- what an attacker could do with it.

You should get a first reply within 7 days. Please give us a reasonable time to release a fix before you share details publicly.

## Supported versions

Kole-Kapi is in early development. Only the latest code on `main` receives security fixes.

## Running it safely

Each team runs its own copy, so a few choices are yours:

- Serve it over HTTPS and set `KOLE_PUBLIC_URL` to the `https://` address.
- Keep the database container unpublished, as in the provided `docker-compose.yml`.
- Use a strong `POSTGRES_PASSWORD` and keep `.env` out of version control.
- Back up the database regularly and test a restore.
- Remember that secret clearing does not detect secrets typed into request bodies or scripts. Ask your team to use variables such as `{{token}}` for credentials.
