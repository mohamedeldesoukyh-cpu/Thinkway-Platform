# Explore welcome integration

Source: owner-supplied Thinkway-Explore-Prototype.zip. The compact blue introduction, eight horizontal feature cards, selected brief and detailed guides are retained. Explore is an internal Media screen, available again from the sidebar and Home navigation.

## Entry behavior

- Dual-module account: sign in → module chooser → Media → Explore on first visit.
- Media-only account: sign in → Media entry → Explore on first visit.
- Accounting-only account: existing Accounting landing.
- Enter workspace / Open feature records a visit. Later Media entries go to Home unless the user enables “Show Explore when I enter Media”.
- Preferences are per account and browser, stored in a versioned HttpOnly cookie for one year. They do not synchronize between devices. Direct feature links, portals and the operational `/media` home retain their behavior.

## Review decisions

1. Replaced hash navigation and fake destination pages with Next routes and allowlisted server actions. Specific campaign and creator reports start at a real selection page; no fabricated record IDs.
2. Replaced simulated roles with real server-side permissions, privileged MFA checks and internal Media access. Destination permissions are rechecked when opening a feature. Portal accounts cannot access Explore or its actions.
3. Included Creator Analytics as active: campaign scope, publication coverage, individual contributions, combined/per-creator reporting, plus the detailed creator profile report accessible through Discovery.
4. Did not publish the reference screenshots: they contain business records. The supplied fictional UI illustrations explain the visual language without embedding private data in public assets. Guides label these as illustrative examples, not live screenshots; screenshot-specific hotspot coordinates were removed.
5. Removed prototype controls, fake account controls, bundled duplicate fonts and unused prototype page styles. Reused the app theme control and shell.
6. Included English and Arabic/RTL, keyboard feature selection, native touch scrolling, reduced motion, accessible modal preview, permission states and invalid-step normalization. Uses the existing app error recovery boundary.
7. Corrected an existing navigation test that still expected `/` to be a navigation item after Home moved to `/media`.
8. Localized labels are server data; fictional previews are reusable self-contained SVG assets. Their illustration styles stay inside the images instead of expanding every route's stylesheet. Performance thresholds are unchanged.
9. Extended the existing compact CSS scope convention to four workspace roots (platform, campaign, billing and legacy home). Original DOM classes remain alongside short CSS aliases, preserving scripts and specificity. A source-AST regression checks that every rendered scope has its alias. Removed unused prototype selectors and used small local SVG icons to keep the release within existing budgets.
10. Feature briefs and guide instructions render on the server. Only the interactive card selection, zoom and preferences hydrate in the browser.
11. Card bodies also render on the server. Navigation and Explore icon shapes are unchanged but share a same-origin SVG sprite instead of embedding their static markup in JavaScript; tests cover every navigation key and the unknown-key fallback. The original chunking configuration and all budget thresholds remain unchanged.

## Verification

Targeted tests cover module landing, preference isolation, first/return visit behavior, portal exclusion, step URLs, safe catalog content and destinations. Additional auth/navigation/classification regressions and the standard TypeScript/build/performance checks are required before development verification. No database migrations, business record mutations or production deployment are part of this change.
