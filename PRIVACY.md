# How CourseDrop handles data

[Back to CourseDrop](README.md) · [Firefox 1.8.1 privacy statement](docs/firefox-privacy.txt)

## Live sync

Sign in directly on NUST LMS. CourseDrop uses your existing browser session. It has no password field. Its website access is limited to HTTPS on `lms.nust.edu.pk` and `www.lms.nust.edu.pk`.

CourseDrop reads your LMS account ID when available, visible course names and IDs, activities, assignment instructions and supported attachments. Requests to the LMS may include your browser’s session cookies, a Moodle session key, course and resource identifiers, and the time of the last check. NUST may log these requests, count an activity as viewed or keep your session active. The first check can fetch material for comparison even if you skip saving existing files.

CourseDrop has no analytics or advertising and sends no course files or account details to the developer. The extension stores settings, account and course identifiers, paths, file metadata, content fingerprints and sync history locally in the browser profile. Notifications are used for sign-in reminders and tests.

## Folder access

Use a dedicated course folder. Chrome can read and write inside the folder you select, including files you added. Chrome stores the folder handle locally. Its optional Windows helper receives a relative file path and fingerprint to open a verified file or its location on request.

Firefox downloads mode uses the browser’s download records. Firefox’s optional Windows helper can receive file data, names, sizes, relative paths, fingerprints and a folder identifier to save, check and open files in the linked folder. It can inspect all files in that folder and its subfolders. The helpers run locally and store their folder bindings on this computer.

## Firefox demo

The demo uses bundled fictional courses. It stores demo settings and records in Firefox session storage and saves real files under `Downloads/CourseDrop Demo`. Existing live sync can continue separately if already configured. Resetting the demo leaves samples on disk and keeps download records for the rest of that browser session.

## Your controls

Pause auto-sync or turn off sign-in reminders in Sync settings. Disconnecting and clearing history removes CourseDrop’s settings and file index. Downloaded files, browser download history and installed helpers remain. Reopening LMS can trigger course detection while the extension is enabled. Remove the extension to stop it entirely. See the [Chrome](chrome/SETUP.txt) and [Firefox](firefox/SETUP.txt) instructions to remove each Windows helper.
