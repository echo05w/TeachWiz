# Changelog

All notable changes to TeachWiz are recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.4.0] - 2026-12-04

### Added
- Owners can remove their own listing from the account page, after confirming in place. A listing with waiting trial requests can't be removed until those requests are answered, so no student request disappears unanswered. New API: `POST /api/listings/delete`.

## [0.3.0] - 2026-12-04

### Added
- Trial lesson requests: students ask a tutor or center for a trial lesson from its listing page, with a preferred time and a message. The provider accepts or declines with a reply from their account, and the student sees the answer in theirs.
- Saved listings: a Save button on every listing card and listing page, and a working Saved page that lists them, so students can shortlist and compare tutors and centers. The list is kept in the browser, so it works without an account.

### Changed
- The database schema moves to version 6 for trial requests. It upgrades automatically on start; back up the database first, because earlier releases refuse a version 6 database.

## [0.2.0] - 2026-12-04

### Added
- `GET /api/health` returns the running version and whether the database answers (200, or 503 when it does not), so a deployment can confirm which release is live.
- Issue templates for bug reports and feature requests.
- Code owners for each area of the code, so every pull request is reviewed by the people responsible for it (#38, #41).
- This changelog.

## [0.1.0] - 2026-10-31

First version, built by team PATRIOTS for the midterm.

### Added
- Email sign-up and sign-in with sessions, and role-based access for students, representatives and admins.
- Representative verification and listing management with admin review.
- Catalog search by subject and keyword, multi-criteria filters and sorting.
- Ratings and reviews, and one-tap call and Telegram buttons on listings.
- Uzbek, Russian and English interface, with responsive pages for phone, tablet and desktop.
- CI pipeline that runs the tests on pushes to main and on pull requests.

[Unreleased]: https://github.com/echo05w/TeachWiz/compare/v0.4.0...HEAD
[0.4.0]: https://github.com/echo05w/TeachWiz/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/mahmudcoding/TeachWiz/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/mahmudcoding/TeachWiz/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/mahmudcoding/TeachWiz/releases/tag/v0.1.0
