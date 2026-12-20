# Hide Page Title

Hide the first H1 of a note when its text exactly matches Obsidian’s visible inline title. Keep the H1 in your Markdown for publishing, export, and the outline.

## Install and use

Requires Obsidian 1.16.0 or later. Tested on macOS. Mobile behavior has not been verified.

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest GitHub release](https://github.com/hellozappa/hide-page-title/releases/latest).
2. Create `.obsidian/plugins/hide-page-title/` in your vault and copy all three files into it. If you use a custom Obsidian configuration folder, use that folder in place of `.obsidian`.
3. Reload Obsidian and enable **Hide Page Title** under **Settings → Community plugins**.

Turn on **Settings → Appearance → Show inline title**. A note named `Example.md` whose first H1 is `# Example` displays only the inline title by default. Matching is case-sensitive. For web clips with a source URL and a title property, the H1 can also match when Web Clipper removed filename punctuation from that title.

- **Hide matching headings in** applies to both views by default. Choose editing or reading view to limit it to that view.
- **Add an H1 from the inline title** is off by default. Enable it to write the inline title as an H1 above the body and below any frontmatter when you open a note with no H1. It respects excluded folders and keeps any existing H1.
- **Hide matching H2 (optional)** is off by default. It requires Inline Subtitle and hides the first H2 when its text matches the subtitle displayed for that note.
- **Excluded folders** accepts one vault-relative path per line and includes subfolders. Use `/` to exclude the entire vault.
- Run **Hide Page Title: Toggle page title (H1)** to reveal a matching H1 or resume automatic hiding for the current note. An Obsidian notice reports whether automatic H1 hiding is paused or resumed. The toggle lasts until the plugin reloads and applies to the views selected in settings.

Hide Page Title runs locally and stores its settings in your vault. It does not send note content, collect telemetry, or update itself. If you enable H1 insertion, the added heading is saved in the note’s Markdown and remains there if you disable or uninstall the plugin.

## Development

With Node.js 24, run `npm ci` to install the locked dependencies. Run `npm run dev` for a watch build. Run `npm run lint`, `npm test`, `npm run build`, and `npm run check:release` to validate changes.

For a release, update `manifest.json`, `package.json`, and the lockfile together, then add the new version to `versions.json`. Tag the checked commit with the exact manifest version, without a `v` prefix. CI verifies the tag and builds the three plugin assets. Review those files before attaching them individually to the GitHub release.

Maintained by Chris Zappa. Report bugs through [GitHub Issues](https://github.com/hellozappa/hide-page-title/issues).

[MIT License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.txt)

## Disclaimer

Use at your own risk. Things might go sideways, hard. I'm not responsible for any data loss or damage. You have been warned.

Always back up your data. Seriously.
