# Accessibility audit

## Automated coverage

Run `npm test -w client` to render the landing page in jsdom and check its landmarks, heading structure, skip link, and axe-core rules. The automated axe check is useful for semantic and markup regressions; it does not replace browser-based contrast, keyboard, or assistive-technology checks.

The current client only implements the public landing page. Authentication, application navigation, project lists, Kanban, task details, comments, menus, and dialogs are not present in this repository's client yet, so they cannot be audited or marked as remediated in this change. Add the same automated and manual checks when those flows are implemented.

## Manual checks for the current page

1. Open `/` in a browser at desktop and mobile widths. Confirm content reflows without horizontal scrolling at 320 CSS pixels and remains usable at 200% zoom.
2. Reload and use only `Tab`, `Shift+Tab`, `Enter`, and `Space`. The first Tab should reveal “Skip to main content”; activating it should move navigation to the main content. All links should have a visible focus indicator and activate with Enter.
3. Confirm the page exposes one main landmark, a named main navigation landmark, a single level-one heading, and a footer using a browser accessibility tree or screen reader.
4. Check the page with a screen reader (NVDA with Firefox/Chrome, or VoiceOver with Safari). Confirm the heading outline and link names are understandable without relying on visual context.
5. In browser developer tools or a WCAG contrast analyzer, sample text and controls over their actual backgrounds. Normal text must reach 4.5:1 and large text and meaningful control boundaries must reach 3:1. Check the page's gradients at their lightest points.
6. Enable the operating system's reduced-motion preference and verify the page remains usable.

## Findings addressed

- Added a skip link, named navigation landmark, main landmark, and explicit page heading association.
- Added visible keyboard focus styles, a 44 CSS pixel minimum target height for primary links, and reduced-motion handling.
- Kept text and control colors high contrast against the dark page palette; verify gradient sampling with the manual contrast step above.

## Findings still open

- The absent application flows listed above need to be built before their keyboard operation, dialog focus restoration, control names, loading/empty/error states, and contrast can be assessed.
- A real-browser axe scan and manual contrast measurement should be completed in CI or during review when a browser accessibility runner is added.
