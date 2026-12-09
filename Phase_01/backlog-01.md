# MVP Backlog: Kole-Kapi

## 1. MVP goal

Developers upload collections and environments. BA, QA, PO, and anyone else who has been given access can download the latest version from the same project page.

**Main scenario:**

1. A developer uploads a collection that contains APIs A, B, and C.
2. Another developer later uploads changes to B and C.
3. The system shows the changes before saving them.
4. After publishing, the latest collection still contains A, the new B, and the new C.
5. Users can download the latest collection and any earlier revision.

"Latest" means **the most recently published revision**. It does not guarantee that the API has been tested or matches a deployment.

## 2. Scope

| Area | MVP decision |
| --- | --- |
| Workspace | One shared workspace |
| Projects | A workspace can hold several projects (applications) |
| Formats | Postman Collection JSON and Environment JSON |
| Access | Admin, Editor, Viewer |
| Collections | Upload, preview changes, publish, download, history |
| Partial updates | Requests that are not in an upload are kept |
| Environments | Upload as a full version, download, history |
| Ownership | Data belongs to the workspace and stays when the uploader's account is deactivated |
| Distribution | A fixed project page behind a login |
| Hosting | Self-hosted on the company's own network |
| Secrets | Secret values are cleared on upload and never stored |

In the MVP, an environment is a **configuration template**, such as a base URL and variable names. Each user fills in tokens, passwords, and API keys on their own computer.

## 3. Required backlog

Each row can become one ticket, split into UI and storage work if needed.

### Epic 1: Access and projects

| ID | Backlog item | Done when |
| --- | --- | --- |
| MVP-01 | Login and simple member management | An Admin can add and deactivate members, and deactivated members cannot access the system. |
| MVP-02 | Roles and permissions | Admins manage members, Editors upload and publish, and Viewers view and download. Access is also checked on every download. |
| MVP-03 | Create and view projects | An Admin can create a project with a name and description, and users only see the projects they have been given. |
| MVP-04 | Workspace data ownership | Deactivating an uploader does not delete any project, collection, environment, or history. |

### Epic 2: Collection storage

| ID | Backlog item | Done when |
| --- | --- | --- |
| MVP-05 | Create a collection and first upload | An Editor picks a project, names the collection, and uploads a file. Invalid files are rejected with a clear reason. |
| MVP-06 | Collection detail page | The page shows the list of requests, method, URL, latest revision, publish time, and uploader. |
| MVP-07 | Download the latest collection | The downloaded file can be imported again and keeps the request configuration, folder structure, and supported settings. |
| MVP-08 | Revision history | Each publish creates an automatic revision number with change notes, the time, and the uploader. Earlier revisions can still be downloaded. |

### Epic 3: Partial updates without losing APIs

| ID | Backlog item | Done when |
| --- | --- | --- |
| MVP-09 | Upload an update to a chosen collection | The Editor picks the target collection, and the upload does not immediately replace the active version. |
| MVP-10 | Preview changes | The preview shows new, changed, and unchanged requests, plus existing requests that are not in the upload. |
| MVP-11 | Confirm request matches | The system suggests matching requests, and the Editor must resolve any uncertain match before publishing. |
| MVP-12 | Merge the update | Existing requests that are not in the upload are kept, and requests chosen for update use the new content. |
| MVP-13 | Remove requests on purpose | An Editor can choose requests to remove from the active version, and the removal is visible in the preview and in the history. |
| MVP-14 | Publish a complete revision | Publishing saves the merged result as a new revision. If it fails, the previous active version stays intact. |
| MVP-15 | Prevent updates from overwriting each other | If the active version changed after the preview was created, the Editor is asked to review again before publishing. |

**Merge rules:**

- Requests that are not in the upload **are kept**.
- New requests are added, and matching requests are updated after the preview.
- Do not rely only on `method + URL`, because one endpoint can have several example requests.
- If a match is uncertain, the Editor chooses "update the existing request" or "add as a new request".
- Changes to shared settings, such as auth, collection variables, and folder scripts, are also shown for review because they can affect existing requests.

### Epic 4: Environments

| ID | Backlog item | Done when |
| --- | --- | --- |
| MVP-16 | Upload an environment per project | An Editor can create an environment named Development, Staging, or anything else by uploading a valid file. |
| MVP-17 | Environment updates and history | An upload is treated as a full version, and the preview shows added, changed, and missing variables before publishing. |
| MVP-18 | Download an environment | Permitted users can download the latest version and earlier versions. |

**Simplification:** partial merging only applies to collections. Environments are replaced as full versions to keep the MVP rules simple.

### Epic 5: Security

| ID | Backlog item | Done when |
| --- | --- | --- |
| MVP-21 | Clear secrets on upload | Values of tokens, passwords, API keys, and `Authorization` headers in collections and environments are cleared before saving, and only variable names are kept. The preview lists what was cleared, and no secret value is ever stored. |
| MVP-22 | Activity log | The system records who uploaded, published, downloaded, or changed access, with the time and project. Admins can view the log. |

### Epic 6: Data resilience and pilot

| ID | Backlog item | Done when |
| --- | --- | --- |
| MVP-19 | Backup and restore | Data and files are backed up, and a restore has been tested successfully. |
| MVP-20 | Real-world flow test | A developer uploads, makes a partial update, a Viewer downloads, and the result is imported again with content that matches the chosen revision. |

## 4. Order of work

### Stage 1: The basic flow works

Build **MVP-01 to MVP-08** and **MVP-21**.

**Result:** the team can store collections in one place, download the latest version, and open the history, with no secrets stored from the first upload.

### Stage 2: Solve partial updates

Build **MVP-09 to MVP-15**.

**Result:** uploading B and C does not remove A. This is the top priority once the basic flow works.

### Stage 3: Ready for a pilot

Build **MVP-16 to MVP-20** and **MVP-22**.

**Result:** collections and environments are ready for one team to try with real data.

## 5. Minimum pages

1. **Login**
2. **Project list**
3. **Project detail**, with Collections and Environments tabs
4. **Collection or environment detail**, with the active version, download, and history
5. **Upload and change preview**
6. **Members and project access**
7. **Activity log** (Admin only)

History and the request list can be part of the detail page and do not need their own pages yet.

## 6. Deferred until after the MVP

- Insomnia and OpenAPI support.
- Converting between formats.
- Multiple organizations or workspaces.
- Public links without login.
- Running or testing APIs.
- A Postman-like request editor.
- Automatic sync with Git or API clients.
- Comments, notifications, and multi-level approval.
- Line-by-line visual diff.
- Central secret management.
- App release labels and bundling collections and environments into a release package.

**Proposals that build on what makes Kole-Kapi different:**

- Plain-language change summary for each revision.
- A start-here page for new members of each project.

## 7. Pilot readiness checklist

- [ ] The first upload of A, B, and C works.
- [ ] Uploading changes to B and C results in A, the new B, and the new C.
- [ ] A is only removed when an Editor chooses to remove it.
- [ ] Uncertain requests are never overwritten silently.
- [ ] A downloaded collection can be imported again.
- [ ] Old revisions can still be downloaded.
- [ ] The latest environment and its history are available.
- [ ] Secret values are cleared on upload and never stored.
- [ ] A Viewer can download but cannot change anything.
- [ ] Data stays available after the uploader's account is deactivated.
- [ ] The activity log shows uploads, publishes, downloads, and access changes.
- [ ] A backup has been restored successfully.

**Pilot success measure:** BA and QA can get the latest collection from the project page without asking a developer to resend the file.
