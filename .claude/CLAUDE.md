When writing code Please follow these guidelines:

# Build & Development

When editing shared packages in this monorepo, ALWAYS rebuild the dist (`npm run build` or equivalent) and restart dependent workers/services before testing. Never assume the compiled output is current.
Add under a

## Frontend / UI Framework section in CLAUDE.md\n\nThis project uses PrimeVue 4. CSS variable prefixes differ from PrimeVue 3 (use `--p-` prefix). Always use PrimeVue 4 component APIs and avoid deprecated PrimeVue 3 patterns. For reactivity with PrimeVue components, use `@update:modelValue` events rather than relying on DOM `type` actions triggering `v-model`.

## Auth & User Management

When implementing auth/login changes (OAuth, email verification, signup flows), NEVER auto-create accounts on login or change existing user fields without explicit confirmation. Always handle edge cases: existing users, missing passwords, account existence checks. Default values for new boolean fields on existing users must be `true` (permissive) to avoid locking out existing users.

## UI & Design Guidelines

- For UI/visual design work: make minimal, targeted CSS changes. Do not remove or restructure content beyond what was requested. When refining layouts, preserve existing content density — removing too much makes sections feel sparse. Always preview changes before presenting them.
- If front-end changes are made, then make sure you take a screenshot using preview_screenshot, evaluate it against these criteria:

1. Correct spacing (8px grid),
2. Brand colors match our tokens in theme.ts,
3. No visual regressions in surrounding elements.

If any criterion fails, fix it and re-screenshot. Keep iterating until all 4 pass. Use TodoWrite to track which criteria passed/failed each round. Only present the final result to me when all checks pass for 2 consecutive screenshots.

## Project Overview section

Stack: TypeScript (primary), Vue 3 + PrimeVue 4 frontend, Node.js backend with MongoDB and ClickHouse. Monorepo with shared packages. Campaign/email platform (CRM) with billing via Stripe, email delivery via KumoMTA, and worker-based job processing.

## Debugging & Testing

When fixing bugs that span backend + worker + database (especially ClickHouse), verify the ENTIRE pipeline end-to-end. A fix in one layer (e.g., query) may mask a separate bug in another layer (e.g., worker processing). Run the full flow, not just the changed component.

# Code Hygiene Instructions

- All logic must be encapsulated in **Classes** (Object-Oriented Programming).
- Use object oriented programming concepts properly. Make sure code is re-usable and structured properly if needs to be.
- While creating/updating services make sure you are keeping service responsibilities in mind, don't randomly put logic in different services.
- Avoid global functions; use static methods if a class instance isn't required.
- Private methods and properties should be prefixed with an underscore (\_).
- After applying any change, check for unused imports and variables.
- Ensure proper error handling (try/catch) is added.
- Never write business logic in controllers, controller's responsibility is only to validate input, gather and format data required for api response.

## Logging & Observability

- Every class must initialize a logger.
- Use `logger.info()` for process milestones and `logger.error()` for catch blocks.
- Format: `[ClassName : MethodName] - Message`.
- Each method is proprely written with comments and each steps of the methods also have proper comments so that other devs can work on it.

## Error Handling

- Use structured try-catch blocks.
- Wrap all API calls in a dedicated service layer.
