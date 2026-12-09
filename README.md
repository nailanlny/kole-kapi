<p align="center"><img src="assets/banner.svg" alt="Kole-Kapi: one home for your team's API collections, hosted on your own network" width="100%"></p>

# Kole-Kapi

**One home for your team's API collections, hosted on your own network.**

[![License: MIT](https://img.shields.io/badge/license-MIT-14b8a6.svg)](LICENSE) ![Status: early development](https://img.shields.io/badge/status-early%20development-f59e0b.svg) ![Self-hosted](https://img.shields.io/badge/hosting-self--hosted-0f766e.svg)

Kole-Kapi (from the Indonesian *"kolek API"*, "collect API") is a self-hosted tool where technical teams keep their latest Postman collections and environments, together with the full history. Developers publish, and everyone else can always find and download the current version.

> **Status: ready for a pilot.** All MVP stages in the [backlog](Phase_01/backlog-01.md) are built: sign-in, projects, members, collections with partial updates and a preview, environments, downloads, revision history, secret clearing, the activity log, and backup scripts. Try it with one team before wider use.

---

## Why Kole-Kapi exists

APIs change every sprint, but the documentation around them often falls behind.

- **"Which file is the latest?"** Collections get shared over chat, email, or drives, and nobody is sure which copy is current.
- **New team members get lost.** Someone who just joined has no single place to find the APIs the team uses, so they have to ask around and wait.
- **Updates overwrite each other.** When one developer exports only the endpoints they changed, the endpoints someone else worked on can disappear.
- **Collaboration features in API tools can change.** In hosted API clients, team features depend on the vendor's plans and policies. These can limit team size or change over time, so they are risky as the team's only record.

Kole-Kapi lives inside your company's network, so your team keeps control of its own API documentation.

## Who it is for

| Role | What they get |
| --- | --- |
| **Developers** | Publish an updated collection in a minute without breaking what others published. |
| **QA** | Test against the latest collection and environment, with older revisions available when needed. |
| **BA and PO** | See which APIs exist and what changed without asking a developer to resend files. |
| **New team members** | Find everything they need to start calling the team's APIs on one page per project. |
| **IT and Security** | Run it on their own servers, where data never leaves and no secrets are stored (see [Security](#security)). |

## How is this different?

**Kole-Kapi does not replace Postman. It makes sure everyone on the team has the same, latest collection.**

| What makes it different | Why it matters |
| --- | --- |
| **Keep your current tools** | Everyone keeps using Postman, even on the free plan. Kole-Kapi is the shared shelf where the latest version is kept. |
| **Partial updates without losing endpoints** | Uploading only the endpoints you changed never deletes the others. A preview shows the result, and a person confirms any match the system is unsure about. Shared folders and plain Git do not do this for you. |
| **Made for the whole team, not only developers** | BA, PO, QA, and new members open a project page and click download. They do not need Git or a paid account. |
| **Secrets are cleared automatically** | Tokens, passwords, and API keys are removed on upload, so the team shares the structure of its APIs without sharing credentials. |
| **Self-hosted and focused** | It runs on your internal network and does one job well instead of trying to be another API client. |

## How it works

1. **A developer uploads** a Postman collection, for example with endpoints **A, B, and C**.
2. **Next sprint, another developer uploads only B and C** with changes.
3. **Kole-Kapi shows a preview** of what is new, what changed, and what stays as it is.
4. **After publishing, the latest collection contains A, the new B, and the new C.** A is not lost.
5. **Anyone with access can download** the latest version, or any earlier revision, and import it back into Postman.

<p align="center"><img src="assets/how-it-works.svg" alt="Revision 1 has A, B and C. A new upload has only changed B and C. The preview keeps A and updates B and C. Revision 2 has A, the new B and the new C." width="100%"></p>

"Latest" means **the most recently published revision**. It does not guarantee that the API has been tested or deployed.

## Key features (MVP)

- **Projects:** Group collections and environments by application.
- **Safe partial updates:** Endpoints missing from an upload are kept. A person must remove an endpoint on purpose.
- **Preview before publish:** See which requests were added, changed, left unchanged, or are missing from the upload. A person must confirm any match the system is unsure about.
- **Full revision history:** Each publish creates a numbered revision with notes, the time, and the uploader. Older revisions stay downloadable.
- **Environments as templates:** Share base URLs and variable names. Each person fills in their own tokens on their own computer.
- **Roles:** Each project has Admin, Editor, and Viewer roles.
- **Team-owned data:** Collections and environments stay when the person who uploaded them leaves the team.
- **Secret clearing:** Token, password, and API key values are removed from collections and environments on upload.
- **Plain-language change summary:** Each revision says what changed in words, such as "2 requests added, 1 changed", with a list of the requests. BA and PO can follow API changes sprint by sprint without opening Postman.
- **Start-here page for new members:** Each project has one page with the collections and environments to download, how to import them, and the variables each person must fill in, including variables a collection uses but nobody has defined yet.
- **OpenAPI import:** Upload an OpenAPI 3 file (JSON or YAML) instead of a Postman collection. It becomes a collection grouped by tag, with example bodies, and later uploads update the same requests, so history and change summaries work the same.

### Not included yet

The change summary, the start-here page and OpenAPI import were proposed after the MVP and are now built. Ideas for what comes next are welcome in Issues.

The MVP does not include other formats (Insomnia, Swagger 2.0), running or testing APIs, a request editor, Git sync, comments, or approvals. The [backlog](Phase_01/backlog-01.md) has the full list.

## Self-hosted by design

You run Kole-Kapi yourself. We provide the software and the setup guide, and your company provides the server.

- **Runs on your internal network.** Once installed, it works without internet access.
- **One command to start:** Docker Compose runs the app and PostgreSQL. The database is not exposed outside the containers.
- **Login:** local accounts today. Single sign-on through your company's identity provider (OIDC, such as Keycloak, Google Workspace, or Microsoft Entra ID) is planned.
- **No limit on team size**, because it runs on your own infrastructure.

## Getting started

You need a server on your network with [Docker](https://docs.docker.com/get-docker/) and Docker Compose.

```bash
git clone https://github.com/nailanlny/kole-kapi.git
cd kole-kapi
cp .env.example .env
# Edit .env: set POSTGRES_PASSWORD (letters and digits) and KOLE_PUBLIC_URL (the address people will open).
docker compose up -d --build
docker compose exec app node scripts/create-admin.ts --email you@company.example --name "Your Name"
```

The last command prints an initial password once. Open `KOLE_PUBLIC_URL`, sign in, then add your team under **Members** and create your first project.

**HTTPS:** put Kole-Kapi behind your usual reverse proxy (for example nginx or Traefik) and set `KOLE_PUBLIC_URL` to the `https://` address. Sign-in cookies are then marked Secure.

**Backups:** everything lives in PostgreSQL. Run these from the folder with `docker-compose.yml`:

```bash
./scripts/backup.sh                       # writes backups/kole-kapi-<date>.sql.gz
./scripts/restore.sh backups/kole-kapi-<date>.sql.gz   # replaces all data, asks first
```

Schedule the backup every night (for example `0 2 * * * cd /opt/kole-kapi && ./scripts/backup.sh`) and copy the files to another machine. **Try a restore on a test install before you rely on it.**

### Development

Requires Node.js 24 or newer and a PostgreSQL 14+ database.

```bash
npm install
DATABASE_URL=postgres://user:password@localhost:5432/kole_kapi npm run dev
npm test          # uses an in-memory PostgreSQL (PGlite); no database needed
npm run typecheck
```

## Security

Collections often contain tokens and passwords by accident. Kole-Kapi is designed so that it stores collections without storing those secrets.

- **Secrets are removed on upload.** Token, password, and API key values in auth settings, headers, variables, query parameters and URLs are cleared before saving. Variable references such as `{{token}}` are kept. The collection page lists where values were removed. Secrets typed into request bodies or scripts are not detected yet.
- **The server checks access for every action**, including every download.
- **Downloads are private.** Every download goes through the server, which checks the member's current access first. There are no public links.
- **Uploads are validated.** Kole-Kapi only accepts valid Postman JSON below a size limit, and never runs scripts inside collections.
- **Activity log:** Kole-Kapi records who uploaded, published, downloaded, or changed access, and when.
- **Deactivated members lose access immediately.** All their sessions end.
- **Passwords and sessions:** passwords are hashed with scrypt, only a hash of each session token is stored, and repeated failed sign-ins lock the email for 15 minutes.

Please do not report vulnerabilities in a public issue. See [SECURITY.md](SECURITY.md).

## Glossary

| Term | Meaning |
| --- | --- |
| **API** | A way for one application to talk to another, for example "get the list of users". |
| **Collection** | A Postman file that lists a team's API requests with their address, method, headers, and example bodies. |
| **Request** | One entry in a collection, for example `GET /users`. |
| **Environment** | A Postman file with variables such as the base URL for Development or Staging. |
| **Revision** | One saved, numbered version of a collection or environment. |
| **Publish** | To save a reviewed upload as the new latest revision. |
| **Self-hosted** | Installed and run on your company's own servers instead of a vendor's cloud. |

## Roadmap

1. ✅ **Basic flow:** login, projects, first upload, download, history, secret clearing, and the activity log.
2. ✅ **Safe partial updates:** preview, request matching, merging, and protection against overwriting.
3. ✅ **Pilot ready:** environments, backup and restore scripts, and an automated end-to-end test of the pilot checklist. Next: a pilot with a real team.
4. **Self-hosting extras:** single sign-on (OIDC) and an installation guide for common setups. Docker Compose is already included.

## Contributing

Contributions are welcome. Kole-Kapi is meant to be adopted and run by each team on its own infrastructure, so improvements that help self-hosting are especially useful. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Kole-Kapi is released under the [MIT License](LICENSE).
