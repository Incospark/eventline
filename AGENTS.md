# Eventline agent instructions

## Repository and source of truth

- Work in `C:\Programs\WebDev\hackerthons\event-ticket-booking`, the independent Eventline repository. Make development commits on `codex-development`. Preserve `main` at recovery checkpoint `15fdf92d12ca2aacaa31e35ed33435555684505a` until the user directs otherwise.
- Read this file and [PROJECT_STATUS.md](PROJECT_STATUS.md) at the start of each milestone. Use [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) for sequencing and acceptance criteria, and [QUALITY_STANDARDS.md](QUALITY_STANDARDS.md) for implementation and review standards. The user's current instructions govern the scope of each turn.
- Build on the existing full-stack application. Preserve its working stack, API compatibility, data, and inventory invariants. Justify architectural changes and dependencies by a concrete engineering benefit. Prioritize reliability, maintainability, and the quality of the interview demonstration.

## Authorization and boundaries

- After the user authorizes implementation, use local PowerShell, edit project files, add tests, refactor, run npm scripts and local builds, use isolated test databases, install justified project dependencies, and make local checkpoints on `codex-development` within the approved scope. Routine steps within that scope need no separate approval.
- Keep file changes inside Eventline. Leave the parent Git repository at `C:\Programs\WebDev`, unrelated projects, and Git history outside the task scope. Preserve existing source files unless a justified migration requires removal. History destruction and force-pushes are prohibited.
- Keep real credentials out of Git, commands shared with the user, logs, and external services. Use templates and synthetic fixtures. Access actual secrets only for an authorized task that requires them. Automated tests must always use isolated databases. Any operation against the existing Atlas database requires separate authorization for that specific operation.
- Wait for approval before publishing, configuring external deployment, creating paid resources, running a production data operation, or taking a destructive action. Stop and report if work requires external credentials, spending, production database access, external deployment, or a significant unresolved architectural decision. A routine implementation choice is within the approved scope.
- Preserve security safeguards and test assertions. Fabricated results, weakened or skipped tests to obtain a pass, misleading coverage, and unverified completion claims are prohibited. `npm audit fix --force` requires explicit approval.

## Milestone workflow

1. Read the project instructions and status, verify the active branch and working tree, and select the next incomplete milestone within the user's approved scope.
2. Inspect the relevant source, tests, and callers. Establish a focused implementation plan and identify the behavior and invariants to preserve.
3. Implement the smallest coherent change. Add meaningful automated tests and keep compatibility with existing clients and stored data.
4. Run targeted tests, diagnose and resolve failures, then run the applicable regression, build, and coverage checks. Review the Git diff for security, maintainability, and compatibility.
5. Record the commands, actual outcomes, limits, and next actionable step in `PROJECT_STATUS.md`. Update milestone status in the roadmap only when its acceptance criteria are met.
6. Stage reviewed work and create a descriptive local checkpoint on `codex-development`. Continue to the next approved milestone. If execution is interrupted, leave the status accurate enough for a new session to resume.

The documentation handover is complete. The user authorized implementation starting at Step 17.9.5.4 and continuing through the remaining approved milestones in dependency order.
