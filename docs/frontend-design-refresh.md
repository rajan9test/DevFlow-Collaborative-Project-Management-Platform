# Frontend landing page refresh

## Goal

Give the existing DevFlow React/Vite landing page a clearer visual identity and a responsive layout while preserving the current application structure and existing links.

## Visual system

- **Display type:** Manrope for large headings and brand wordmark.
- **UI/body type:** DM Sans for navigation, descriptions, labels, and supporting copy.
- **Palette:** near-black canvas, slate surfaces, soft lavender accents, and mint highlights.
- **Layout:** centered max-width content, consistent section spacing, responsive grids, and a sticky translucent header.
- **Motion:** subtle hover transitions, smooth anchor scrolling, and a reduced-motion override.

Fonts are loaded from Google Fonts with system sans-serif fallbacks. The page remains readable if the font provider is unavailable.

## Page structure

1. Sticky header with brand, in-page navigation, and GitHub project link.
2. Hero section with the main value proposition and a dashboard-style preview.
3. Technology strip identifying the current stack.
4. Three feature cards for planning, task tracking, and collaboration.
5. Three-step workflow explanation.
6. Closing call-to-action and footer.

## Accessibility and responsive behavior

- Semantic header, navigation, main content, sections, and footer.
- Descriptive link labels and accessible navigation label.
- Visible keyboard focus styles.
- Decorative dashboard preview is labelled as illustrative; it is not a live product screen.
- Layout adapts for tablet and mobile widths, including a compact preview.
- `prefers-reduced-motion` disables smooth and animated transitions for users who request reduced motion.

## Scope boundaries

This change is a presentation-layer refresh only. It does not add authentication, live project data, task CRUD, or a working dashboard. The preview uses static sample content to communicate the intended product direction.

## Validation

Run from the repository root:

```bash
npm install --no-audit --no-fund
npm run build -w client
```

The GitHub Actions pull-request workflow also runs backend checks and tests alongside the client production build.
