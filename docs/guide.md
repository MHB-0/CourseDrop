# Folder rules and file checks

[Back to CourseDrop](../README.md) · [Privacy](../PRIVACY.md)

## Build a folder layout

In **Sync settings**, open **Folder structure** and select **Edit**. Keep the default for all courses or choose a single course. Pick course first, material type first, or course only. A slash adds a subfolder.

| To do this | Change this setting |
| --- | --- |
| Put all slides under Notes | Set the slides path to `Notes/Slides`. |
| Keep assignments and labs together | Set both paths to `Coursework`. |
| Collect past papers | Add `Exam Prep/Past Papers` with keywords `midterm, final`. |
| Keep a personal notes folder | Add `Personal Notes` and leave keywords empty. |
| Place books at course level | Clear the path for Books. |

Custom rules match words and phrases in a filename, activity title or section. The first matching rule wins. A rule for “quiz” can sort a handout named “Quiz 1”. It cannot access a quiz attempt.

Click **Apply** and save settings. New saves and manual restores follow the current layout. Changing or removing a rule leaves existing files in place. Chrome and the Firefox Windows helper can create empty custom folders. Firefox downloads mode creates a folder when it saves a file there.

![Custom folder editor with Quizzes, Past Papers and Personal Notes](images/folder-rules.png)

## Read the file list

Open **Course files**, choose a course and search by filename or path. **Sync now** checks LMS. **Refresh folder** rechecks local files or download records.

| What you see | What you can do |
| --- | --- |
| Synced | Use **Open** or **Folder** when available. Chrome needs its Windows helper for these actions. |
| Not downloaded | Click **Download** to restore a single item or fetch a file skipped on the first sync. |
| Extra files | Inspect unmatched files and local edits inside the linked folder. These may include your own notes. |
| Unverified or check failed | Check folder permission and LMS access, then retry. |

The progress percentage counts files processed during the current check. The total may grow as CourseDrop finds attachments. A skipped item counts toward progress. A failed transfer can remain in the remaining count.

## Switch browsers or reconnect a folder

Pause the old installation first. The browsers keep separate indexes. Chrome and Firefox with the Windows helper can compare local files, and the first check may transfer data to compare contents. In Firefox’s linked mode, keep the same course and category paths. Moved or renamed files may produce extra copies. Firefox downloads mode cannot scan an old Chrome folder. Clearing browser download history can make its status inaccurate.

## If a scheduled check stops

- **Session expired** — Open the LMS dashboard and sign in again in the same browser profile. If needed, use **Sync now**. A paused schedule stays paused.
- **Folder unavailable** — Restore access or reconnect the same dedicated folder. If you use a Windows helper, check that it is linked to the current folder and extension.
- **No notification** — Enable auto-sync and sign-in reminders. Try **Send test notification** and check browser and system notification settings.
- **File missing** — Check the activity on LMS. CourseDrop handles supported resources and assignment attachments. It does not follow external download links, access submissions or fetch files over 200 MiB.
