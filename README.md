# CourseDrop for NUST LMS

<p align="center">
  <a href="https://github.com/MHB-0/CourseDrop/releases/download/v1.8.1/CourseDrop-Chrome-1.7.1.zip">
    <img src="https://img.shields.io/badge/Download_Chrome-1.7.1-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Download Chrome">
  </a>
  <a href="https://github.com/MHB-0/CourseDrop/releases/download/v1.8.1/CourseDrop-Firefox-1.8.1.zip">
    <img src="https://img.shields.io/badge/Download_Firefox-1.8.1-FF7139?style=for-the-badge&logo=firefoxbrowser&logoColor=white" alt="Download Firefox">
  </a>
  <a href="https://github.com/MHB-0/CourseDrop/releases/latest">
    <img src="https://img.shields.io/badge/All_Downloads-181717?style=for-the-badge&logo=github&logoColor=white" alt="All Downloads">
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/github/downloads/MHB-0/CourseDrop/total?style=flat-square&color=black" alt="Downloads">
  <img src="https://img.shields.io/github/stars/MHB-0/CourseDrop?style=flat-square&color=black" alt="Stars">
  <img src="https://img.shields.io/github/last-commit/MHB-0/CourseDrop?style=flat-square&color=black" alt="Last commit">
</p>

> Firefox requires temporary installation until a Mozilla-signed build is available.

Save lecture slides, assignment briefs and lab files to the right course folder as instructors post them. CourseDrop checks selected courses on a schedule while your browser is running. You can close the LMS tab.

**[Set up Chrome](chrome/SETUP.txt) · [Set up Firefox](firefox/SETUP.txt) · [Customize folders](docs/guide.md) · [Privacy](PRIVACY.md)**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/chrome-library-dark.png">
  <img src="docs/images/chrome-library.png" alt="A sample Computer Systems course with five files saved and a Download button for the missing Digital Design book." width="900">
</picture>

## Start here

Download and extract the repository ZIP or use a local checkout. Each browser has a separate build. You can load either directly from this tree.

| Desktop browser | Load the extension | Where files go |
| --- | --- | --- |
| **Chrome 116+** · 1.7.1 | Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose [chrome](chrome/). | Directly into a folder you grant access to. An optional Windows helper opens files and folders. |
| **Firefox 140+** · 1.8.1 | Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and select [firefox/extension/manifest.json](firefox/extension/manifest.json). | A subfolder of Downloads, or a linked folder with the optional Windows helper. |

Firefox removes temporary add-ons on restart. The Firefox build here is unsigned. For ongoing use on standard Firefox, use a Mozilla-signed build when available.

### Try the Firefox demo

Choose **Try demo** and keep both sample courses selected. Click **Start syncing** to save five sample files to `Downloads/CourseDrop Demo`. Run **Sync now** again to see which files are skipped. **Add sample file** simulates an upload, and **Simulate timeout** tests the sign-in reminder. The demo needs no university account. The sample downloads are real and stay on disk after you exit.

<details>
<summary>See the two sample courses</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/firefox-demo-dark.png">
  <img src="docs/images/firefox-demo.png" alt="Firefox demo showing Data Structures and Digital Logic with five sample files saved." width="850">
</picture>

</details>

### Sync your courses

1. Open [NUST LMS](https://lms.nust.edu.pk/) in the same browser profile, sign in and visit the dashboard.
2. Open CourseDrop and choose **Set up sync**. Check your course list, choose a dedicated folder and set how often to check. Clear **Download existing materials** if you only want future uploads.
3. Open **Folder structure** to add a rule. For example, direct files containing `midterm` or `final` to `Exam Prep/Past Papers`. Click **Apply**, then **Start syncing**.
4. Use **Course files** to check what’s saved and download missing items individually. Leave sign-in reminders enabled to hear when a scheduled check finds an expired session.

## What to expect

- **Scheduling** · Choose checks every 15, 30, 60, 180 or 360 minutes, or run **Sync now**.
- **Duplicate handling** · Matching files can be skipped. Different versions with the same name get a numbered filename. Firefox downloads mode relies on browser records, so it cannot recognize an existing Chrome folder.
- **Local files** · Chrome and the Firefox Windows helper can also show unmatched files, such as your own notes. Changing folder rules leaves existing files where they are.
- **Limits** · Supported materials up to 200 MiB each. Check LMS for official deadlines, restricted content, grades and submissions. CourseDrop does not attempt quizzes or submit work.

Read the [folder and file guide](docs/guide.md) for setup examples and troubleshooting.

## Development

The browser folders contain readable JavaScript, HTML, CSS and static assets. Windows helper sources and per-user installers are inside each browser’s `Windows/` folder. From the repository root, run `node --test tests/smoke.test.mjs` with Node.js 24. The checks run offline without a browser or account.

For a bug report, include your browser version, save method and steps to reproduce with sample data. Remove names, IDs, private links, access tokens and course content from examples.

CourseDrop is independent of NUST. The sample screenshots use fictional data. DM Sans is distributed with its [font license](chrome/fonts/dm-sans-LICENSE.txt).
