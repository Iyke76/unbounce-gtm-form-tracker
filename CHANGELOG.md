# Changelog

## 3.5.1 (2026-12-18)

Fixes from a test on published Unbounce pages, one from the current builder and one from the older builder, with Unbounce's own scripts running. No new options and no change to event names or keys.

- The confirmation dialog is seen as `confirmation_render`. Unbounce opens it as a lightbox outside the form, which 3.5.0 did not watch, so a lead only counted if the visitor left the page within the submit window. A visitor who read the dialog for longer was counted as an abandon
- A submit that the browser's own validation blocked (for example a badly typed email in a `required` field), followed by leaving the page, no longer counts as a lead. Any failed attempt now stops the `pagehide` guess until the visitor submits again
- Pages from the older builder are tracked. Their button is a link outside the `<form>`, so 3.5.0 never saw the submit and counted valid leads as abandons. The listener now finds that button, and the older builder's error box at the top of the page counts as a failed attempt
- Pressing Enter, and the button click the browser makes for it, count as one attempt, not two

Known gap, unchanged: if Unbounce's server rejects a valid submit (it shows an alert) and the visitor then leaves within the submit window, the `pagehide` guess still counts a lead. `strictSuccess: true` removes it, but it also drops real redirect leads, so use it only where a dialog or a thank-you page confirms every lead.

## 3.5.0 (2026-12-18)

Privacy and data-minimisation update (the v3.4.0 changes, shipped here for the first time) plus form abandonment tracking. Every change is config-controlled: `payload: 'full'` + `failedPayload: 'full'` + `piiMode: 'plain'` + `trackAbandon: false` reproduce the 3.3.0 payload apart from the fixes marked *.

**Check your numbers after updating:** lead counts can go down where people left the page after a validation error, because 3.3.0 counted those as leads. They can go up where visitors submit with the Enter key and the page redirects, which 3.3.0 missed.

- `event` is the first key in every push
- `piiMode`: `'plain'` (default, as before), `'hashed'` (email and phone only as `ec_email_sha256` / `ec_phone_sha256`, with `hashWaitMs` so an instant submit still gets its hash) or `'none'` (no contact data)
- `rawFields` accepts an array of field IDs as an allowlist
- `formNameField` (default `'form_name'`): a Hidden field, pushed as `form_name` and never classified as contact data
- `failedPayload: 'minimal'` (default): failed events carry no contact data, hashes or raw fields
- `payload: 'lean'` (default): no `ec_attribution` object, `ec_first_landing`, `ec_first_referrer`, `ec_first_ts`, `ec_time_to_submit_ms` or `form_url`, no blank keys; `ec_tracker_version` and `ec_dedupe_basis` only with `debug: true`
- Stale-key reset: keys from an earlier push that the new event does not set are cleared first
- In `'hashed'` and `'none'` mode the thank-you recovery copy holds no plain contact data and lives in sessionStorage only
- New `unbounce_form_abandon` event: a started form left unsubmitted (`pagehide`, tab hidden, SPA route change), with `ec_abandon_stage`, `ec_abandon_field`, `ec_fields_completed`, `ec_fields_total` and `ec_time_on_form_s`. Never carries what was typed. `trackAbandon` and `abandonOnHidden` options
- A success after the visitor came back to a hidden tab carries `ec_resumed: true`, on the form page and on a thank-you page
- Heartbeat adds `ec_pii_mode` and `ec_abandon`; `status()` lists the new options and per-form abandon state
- \* A submit with a validation error showing, followed by leaving the page, no longer fires a success. 3.3.0 counted it as a lead
- \* A submit with the Enter key is seen as a submit, not only a button click
- \* Unticked checkboxes and radio buttons are no longer read as values. 3.3.0 could read an unticked radio option as the value, and when the form was cleared before the confirmation, the unticked options made it look filled, so the contact data was lost (K3)
- \* Only fields that look like a name go into `ec_name` (K5). A field such as Roof Type or Project Location used to end up there. Fields with no label, placeholder or name-like field ID keep the old behaviour; email, phone and zip are still found by value
- \* A success never borrows another form's stored data, and a thank-you page only recalls a form that was actually submitted, not one that was only typed into (K1)
- \* Lean mode always drops `form_url` (K2)
- \* `ec_resumed` travels in the stored record, so a thank-you page success keeps it (K4)
- \* A form that another script (such as WhatConverts) wraps in its own `<form>` tag is tracked once
- \* API key, secret, access or auth token, CSRF and nonce fields are always stripped
- \* With PII consent denied, the first, last, company and address keys are stripped too (3.3.0 stripped only name, email and phone)
- Public tests (`npm test`) and an importable GTM container

Based on Unbounce's published page markup and documentation (December 2026) and automated tests with a stand-in for Unbounce's form runtime. Not yet tested on a live Unbounce page.

## 3.3.0 (2026-11-06)

Rebuilt from the universal tracker v3.3.0. Existing event names and keys are unchanged, so current triggers and variables keep working.

- `ec_first_name`, `ec_last_name`, `ec_company`, `ec_street`, `ec_city`, `ec_region`, `ec_postal_code` and `ec_country`
- Phone validation to E.164, with `defaultCountryCode` and `countryCodeField`
- Consent queue: events raised while analytics consent is denied replay when it is granted
- First and last touch attribution with click IDs
- Failure diagnostics: `ec_submit_attempt`, `ec_time_to_submit_s`, `ec_fast_submit`, `ec_failed_fields`
- `strictSuccess` to drop inferred successes
- `rawFields` and `redactFields`. The GTM file now ships `rawFields: false`, so `ec_raw_fields` is off unless you turn it on
- Password, card, SSN and IBAN style field names are always stripped

## 3.0.1

Initial standalone Unbounce release prepared for public GitHub publishing.

### Included

- Unbounce-only confirmation-render-based tracking.
- `unbounce_form_success` and `unbounce_form_failed` dataLayer events.
- First-interaction event: `ec_form_interaction`.
- Load diagnostic event: `ec_tracker_initialized`.
- Consent detection for Google Consent Mode v2, OneTrust, and Cookiebot.
- `window.EC_FORM_CONSENT_CHECK` override hook.
- PII redaction when PII consent is denied.
- Optional SHA-256 hashing for normalized email and phone values.
- Duplicate success suppression using a 5-minute session dedupe ledger.
- SPA route-change rescanning.
- GTM Custom HTML paste-ready file and raw JavaScript file.

### Privacy hardening

- Debug logging defaults to disabled.
- Dedupe runs after PII redaction.
- Analytics-denied consent prevents event firing and storage writes.
- PII-denied consent redacts both stored and in-memory recall data.

### Fixed before public release

- Corrected heartbeat tracker version reference for the Unbounce standalone.
- Removed `<script>` wrapper from the raw `.js` file.
- Added native validity checking to the `pagehide` fallback guard.
