# Unbounce GTM Form Tracker

Confirmation-render-based form tracking for Unbounce forms in Google Tag Manager.

This standalone tracker fires dataLayer events when Unbounce forms produce an observable success signal, render a validation failure, redirect after a valid submit, or are started and left without a submit. It is built for GTM, GA4, server-side GTM, Meta CAPI, and Google Enhanced Conversions workflows where button-click tracking is too noisy.

## Why this exists

Most form tracking is wired to a submit button click or a thank-you page view.

Click tracking counts validation failures, repeated clicks, and rage clicks. Thank-you-page tracking can count refreshes, direct visits, and bookmarked URLs. This script watches Unbounce form behavior so the dataLayer event is closer to a real form outcome.

## Files

| File | Use case |
| --- | --- |
| `unbounce-form-tracker.js` | Raw JavaScript for GitHub, CDN, or custom hosting. Do not wrap this file in another `<script>` tag when loading by URL. |
| `unbounce-form-tracker.gtm.html` | GTM Custom HTML paste-ready version. Includes the `<script>` wrapper and a production config block at the top. |
| `unbounce-gtm-container.json` | Importable GTM container: the listener, GA4 `generate_lead` / `form_failed` / `form_abandon`, a Google Ads conversion with Enhanced Conversions, triggers and variables. Import with **Merge** and **Rename conflicting**. |

## Events

```text
unbounce_form_success
unbounce_form_failed
unbounce_form_abandon
ec_form_interaction
ec_tracker_initialized
```

### Success event

`unbounce_form_success` fires on the first of these after a submit (button click or the Enter key):

- The confirmation dialog or a success/thank-you node renders (including Unbounce's lightbox dialog, which is added outside the form)
- The form is removed or hidden
- A new node appears next to the form during the submit window
- The page unloads inside the submit window (`pagehide`, Unbounce's redirect after a valid submit), with no validation error showing
- A same-domain thank-you page loads and finds the stored record of a form that was submitted

A validation error that is still showing blocks all of the on-page signals, so a failed submit followed by leaving the page is not a lead.

### Failure event

`unbounce_form_failed` fires when the browser raises an HTML5 `invalid` event or a validation error renders after the visitor has interacted with the form and submitted.

By default (`failedPayload: 'minimal'`) a failed event carries no contact data, hashes or raw field values. It keeps the form metadata and `ec_detection_method`. Set `failedPayload: 'full'` for the v3.3.0 behaviour.

### Abandon event

`unbounce_form_abandon` fires when a visitor starts a form and leaves without submitting. See [Form abandonment](#form-abandonment).

### Diagnostic events

`ec_form_interaction` fires once per form after the first real input. It carries metadata only, no PII.

`ec_tracker_initialized` fires once per page load so you can confirm the script loaded before a test submission.

## Payload example

Default (`payload: 'lean'`, `piiMode: 'plain'`):

```js
{
  event: "unbounce_form_success",
  ec_name: "Jane Doe",
  ec_first_name: "Jane",
  ec_last_name: "Doe",
  ec_email: "jane@example.com",
  ec_phone: "+15551234567",
  form_name: "quote_request",
  form_cta: "Get a quote",
  form_platform: "unbounce",
  form_position: "top",
  form_index: 1,
  form_id: "page-id:a",
  ec_event_id: "uuid-v4",
  ec_detection_method: "confirmation_render",
  ec_submit_attempt: 1,
  ec_time_to_submit_s: 42,
  ec_fast_submit: false,
  ec_first_source: "google",
  ec_first_medium: "cpc",
  ec_last_source: "google",
  ec_last_medium: "cpc",
  ec_click_id: "Cj0K...",
  ec_click_id_type: "gclid"
}
```

- `event` is always the first key.
- Lean mode drops the `ec_attribution` object, `ec_first_landing`, `ec_first_referrer`, `ec_first_ts`, `ec_time_to_submit_ms` and `form_url` (GA4 already has `page_location`), plus any blank key. `ec_tracker_version` and `ec_dedupe_basis` are only sent with `debug: true`.
- `payload: 'full'` restores the v3.3.0 key set.
- `form_id` is the Unbounce page ID and variant (`page-id:a`).
- `form_name` comes from a Hidden field (see Platform notes). Use it in triggers so they keep working when a page is copied or a variant is added.
- With `rawFields: true`, `ec_raw_fields` is added with every captured field and its `_bucket` classification. `rawFields` also accepts an allowlist of field IDs, e.g. `rawFields: ['service', 'location']`.
- With `hashPii: true`, `ec_email_sha256` and `ec_phone_sha256` are added.
- Before each push, keys from an earlier push that the new event does not set are cleared, so one form's data never leaks into the next event in GTM's data model.

When PII consent is denied, contact keys, hashes and raw fields are removed and `ec_pii_redacted: true` is added.

## Privacy modes

| `piiMode` | Payload | Browser storage (thank-you recall) |
| --- | --- | --- |
| `'plain'` (default) | Normalised contact keys (`ec_email`, `ec_phone`, name, address) | localStorage and sessionStorage, as in v3.3.0 |
| `'hashed'` | No plain contact keys. Email and phone only as `ec_email_sha256` / `ec_phone_sha256` | sessionStorage only: no plain contact data, choice fields, allowlisted fields and the hashes |
| `'none'` | No contact keys and no hashes | sessionStorage only, no contact data |

In `'hashed'` mode the listener waits up to `hashWaitMs` (default 300 ms) for the hash before it pushes, so an instant submit still gets its hash. In `'hashed'` and `'none'` mode without an allowlist, `ec_raw_fields` keeps only select, radio and checkbox values.

Recommended for most sites:

```js
piiMode: 'hashed', payload: 'lean', failedPayload: 'minimal', rawFields: false
```

Need the v3.3.0 payload exactly? Use `payload: 'full'`, `failedPayload: 'full'`, `piiMode: 'plain'` and `trackAbandon: false`. Only the safety fixes marked * in the changelog stay.

## Form abandonment

`unbounce_form_abandon` tells you who started a form and left without submitting, which field they stopped on, how far they got and how long they spent. **It never sends what was typed**: no field values, contact keys, hashes or raw fields, in any privacy mode.

- **Started** means the first `input` or `change` that leaves a field with a value (autofill and picking a dropdown option count). Focus alone does not count. Hidden fields, redacted fields, the `form_name` field and spam-trap inputs that can't be tabbed to are not counted.
- **Exit signals**: `pagehide`, the tab going hidden (`abandonOnHidden`, catches mobile closes), and SPA route changes. The first one wins, and a form fires at most one abandon per page load.
- **Never fires** after a success, while a submit is still waiting for its result (the redirect to a thank-you page), or when analytics consent is denied.
- **Stage**: `before_submit` (never submitted) or `after_error` (submitted, an error was shown, no success).
- **Coming back**: if the abandon fired because the tab went hidden and the visitor comes back and submits, the success carries `ec_resumed: true`, also when that success fires on a thank-you page after a redirect.

```js
{
  event: "unbounce_form_abandon",
  form_id: "page-id:a",
  form_name: "quote_request",
  form_platform: "unbounce",
  form_position: "top",
  form_index: 1,
  ec_detection_method: "pagehide",   // pagehide | visibility_hidden | spa_route
  ec_abandon_stage: "before_submit", // before_submit | after_error
  ec_abandon_field: "phone_number",  // the last field the visitor was in
  ec_fields_completed: 3,
  ec_fields_total: 6,
  ec_time_on_form_s: 47,
  ec_event_id: "uuid-v4"
}
```

`ec_abandon_field` is the field ID from the Unbounce form builder (`(redacted)` for a redacted field name). Unbounce forms are one page, so there is no `ec_form_step`.

Turn the event off with `trackAbandon: false`. Don't send abandons to Google Ads or Meta as conversions.

## Quick start in GTM

1. Open Google Tag Manager and create a **Custom HTML** tag.
2. Paste the full contents of `unbounce-form-tracker.gtm.html`.
3. Trigger it on **All Pages (Page View)**, or **Consent Initialization** if your consent setup needs the tracker early.
4. Create a **Custom Event** trigger with regex `^unbounce_form_(success|failed)$`, or event name `unbounce_form_success` for leads only. Give `unbounce_form_abandon` its own trigger and GA4 `form_abandon` tag.
5. Create Data Layer Variables for the keys you need (`form_id`, `form_name`, `ec_detection_method`, `ec_event_id`, `ec_email`, `ec_phone`, ...).
6. Attach your GA4, Google Ads, Meta or server-side GTM tags to the trigger.
7. Preview, submit a real test form, confirm one `unbounce_form_success`, then publish.

Or skip steps 1 to 6: import `unbounce-gtm-container.json` (Admin, Import Container, choose **Merge** and **Rename conflicting tags, triggers and variables**). It adds the listener, the GA4 `generate_lead`, `form_failed` and `form_abandon` tags, a Google Ads conversion with Enhanced Conversions, the triggers and variables, in one folder. Then fill in the three `Const -` variables and turn on user-provided data in the container's Settings.

Retire any old click or thank-you trigger for the same form, otherwise each lead is counted twice.

## Loading as raw JavaScript

If you host `unbounce-form-tracker.js` yourself, load it like this:

```html
<script src="https://your-domain.example/unbounce-form-tracker.js"></script>
```

Do not use `unbounce-form-tracker.gtm.html` as a hosted JavaScript file. It is only for GTM Custom HTML paste-in use.

## Platform notes

- **`form_id`** is the page ID and variant from the form's hidden `pageId` and `pageVariant` inputs, so variant A and B report separately.
- **`form_name`**: add a **Hidden** field in the Unbounce form builder whose field ID is `form_name`, or set `formNameField` to the field ID you use. Its value is never treated as contact data.
- **Field keys** in `ec_raw_fields`, `ec_abandon_field` and `rawFields` allowlists are the field IDs from the form builder.
- **Checkboxes and radio buttons**: only ticked options are read. If the form is cleared before the confirmation shows, the listener keeps the values it read at submit.
- **Enter key**: a submit by pressing Enter in a field counts the same as a button click.
- **`ec_name`**: only a field that looks like a name fills it. Give custom fields a clear label or field ID.
- **Call tracking scripts** (such as WhatConverts) that wrap the Unbounce form in their own `<form>` tag are handled: the form is tracked once.
- **Redirects**: when the form goes to a URL after submit, the success fires on `pagehide` (same tab), or on a same-domain thank-you page from the stored record. A redirect to another domain can't use the stored record.
- Storage is namespaced (`ec_unbounce_form_data`), so it can run next to other standalones, but not next to the universal tracker.

## Configuration

Edit the config block at the top of the GTM file, or define `window.EC_FORM_CONFIG` before the raw `.js` loads.

| Option | Default | What it does |
| --- | --- | --- |
| `debug` | `false` | `[EC]` console logs. Testing only |
| `piiMode` | `'plain'` | `'plain'`, `'hashed'` (email and phone only as SHA-256) or `'none'` (no contact data). See Privacy modes |
| `hashPii` | `false` | Add SHA-256 hashes of email and phone (HTTPS only). Forced on by `piiMode: 'hashed'` |
| `hashWaitMs` | `300` | In hashed mode, how long to wait for the hash before pushing |
| `rawFields` | `false` | Include `ec_raw_fields`, or pass an array of field IDs as an allowlist. Keep it out of GA4 |
| `payload` | `'lean'` | `'lean'` sends only keys with a use; `'full'` = v3.3.0 key set |
| `failedPayload` | `'minimal'` | `'minimal'` = no contact data on failed events; `'full'` = v3.3.0 behaviour |
| `formNameField` | `'form_name'` | Hidden field (its field ID) whose value is pushed as `form_name` |
| `trackAbandon` | `true` | Push `unbounce_form_abandon` when a started form is left unsubmitted |
| `abandonOnHidden` | `true` | Also treat the tab going hidden as an exit. `false` = only `pagehide` and SPA route changes |
| `dedupe` | `true` | Suppress a repeat success for the same form and person within 5 minutes |
| `allowRecoverySuccess` | `true` | A failed attempt followed by a corrected resubmit fires both the failure and the success |
| `strictSuccess` | `false` | Drop inferred successes (`pagehide`, `form_removed`) |
| `defaultCountryCode` | `"1"` | Phone fallback when the form has no country field |
| `countryCodeField` | `""` | Exact field name holding an ISO2 or dial code |
| `redactFields` | `[]` | Extra field names (strings or RegExps) to strip |
| `extraThankYouPatterns` | `[]` | Extra thank-you URL substrings |
| `queueOnDenied` | `true` | Queue events while consent is denied and replay them on grant |
| `submitWindowMs` | `15000` | How long after submit a success signal is accepted |
| `ttlMs` | `600000` | Freshness window for thank-you recall |

Password, card, SSN, IBAN and similar field names are always redacted, and so are API key, secret, access or auth token, CSRF and nonce fields.

Reproduce the v3.3.0 payload: `payload: 'full'`, `failedPayload: 'full'`, `piiMode: 'plain'`, `trackAbandon: false`.

## Consent

Auto-detected: Google Consent Mode v2, OneTrust, Cookiebot.

For anything else, define this before the tracker loads:

```html
<script>
window.EC_FORM_CONSENT_CHECK = function () {
  return { analytics: true, pii: false };
};
</script>
```

| Consent state | Behavior |
| --- | --- |
| `analytics: false` | Nothing fires and nothing is stored. Events queue and replay on grant |
| `pii: false` | Events fire without contact keys, hashes or raw fields, and with `ec_pii_redacted: true` |

If no CMP or override is found, the tracker assumes full consent. Match that to your own legal requirements.

## PII warning

`ec_name`, `ec_email`, `ec_phone`, the address keys and `ec_raw_fields` are for Enhanced Conversions, Meta CAPI and first-party CRM workflows. **Do not send them to GA4.** GA4's terms prohibit PII in event parameters. Send `form_id`, `form_name` and `ec_detection_method` to GA4 instead. If you don't need plain contact data in the browser at all, use `piiMode: 'hashed'` (Enhanced Conversions and Meta accept the hashes) or `piiMode: 'none'`.

## GA4 reporting

- Success: send `form_id`, `form_name` and `ec_detection_method`. Don't send `form_url` (GA4 has `page_location`) or `form_platform` (always `unbounce`).
- Failed: `failure_reason` = `ec_detection_method`. Register it as an event-scoped custom dimension.
- Abandon: a GA4 event tag `form_abandon` with `form_id`, `form_name`, `abandon_stage`, `abandon_field`, `abandon_trigger` (from `ec_detection_method`), `fields_completed`, `fields_total` and `time_on_form` (from `ec_time_on_form_s`). Register the first four text parameters as custom dimensions and `fields_completed`, `fields_total` and `time_on_form` as custom metrics (unit Standard; `time_on_form` can use Seconds).
- Funnel: `ec_form_interaction` (form start) to `form_abandon` / `form_submit`, broken down by `abandon_field` and `abandon_stage`. Filter out `abandon_trigger = visibility_hidden` when you compare with later successes.
- Step-by-step setup: [GA4 custom dimensions how-to](https://iyrexmedia.com/gravity-forms-gtm-tracking/#ga4-dimensions).

## Detection methods

Every success/failure event includes `ec_detection_method`.

Common success methods:

```text
confirmation_render
form_removed
generic_node
stored_recall
pagehide
```

Common failure methods:

```text
invalid_event
error_render
```

`pagehide` is the weakest success method. It exists because Unbounce can redirect after submission. Since 3.5.0 it no longer fires while a validation error is showing, and since 3.5.1 it never fires after a failed attempt (an error message, or the browser's own validation blocking the submit) until the visitor submits again. Segment or QA those events separately if you use them for paid-media optimization.

`generic_node` is also a fallback. It helps catch plain Unbounce confirmation replacements, but it should be tested on pages with heavy popups, chat widgets, or A/B testing scripts.

## Debugging

```js
window._ecFormTrackers.unbounce.status()
```

Returns version, consent state, forms attached, the last event, the active config and per-form abandon state.

Set `debug: true` while testing to see `[EC]` logs. Logs can contain lead data, so never leave debug mode on in production.

## Browser support

The script uses standard browser APIs including:

- `MutationObserver`
- HTML5 `invalid` events
- `localStorage`
- `sessionStorage`
- `history.pushState`
- `crypto.randomUUID` with fallback
- `crypto.subtle` for optional hashing

Optional SHA-256 hashing requires a secure context, usually HTTPS.

## Known limitations

- `pagehide` and `generic_node` are inferred. Set `strictSuccess: true` to drop them, along with `form_removed`.
- `generic_node` can be noisy on pages where unrelated DOM changes appear next to the form during the submit window.
- `unbounce_form_failed` relies mainly on the browser's `invalid` event. Unbounce's own inline error labels may not fire it on every page; they still block a false success and set the `after_error` abandon stage.
- Cross-domain redirects cannot use same-domain stored recall after navigation.
- Bot or spam submissions that pass Unbounce validation can still count as success. Use `ec_fast_submit` to filter.
- Phone normalization is best-effort.
- Unbounce page templates can be customized heavily. Always test on a real page before publishing GTM changes.

## Suggested GTM triggers

Success trigger:

```text
Event name equals unbounce_form_success
```

Failure trigger:

```text
Event name equals unbounce_form_failed
```

Abandon trigger (its own GA4 `form_abandon` tag, never an ad conversion):

```text
Event name equals unbounce_form_abandon
```

Interaction trigger:

```text
Event name equals ec_form_interaction
```

Diagnostic trigger:

```text
Event name equals ec_tracker_initialized
```

## Version

Current version: `3.5.1`. See `CHANGELOG.md`.

## Tests

`npm install` then `npm test` runs the listener in jsdom with a stand-in for Unbounce's form behaviour (validation, the reset before the confirmation dialog, redirects), and compares it with the v3.3.0 baseline in `test/fixtures/`.

## License

MIT. See `LICENSE`.

## Author

Iyke Abel  
LinkedIn: https://www.linkedin.com/in/iykeabel/  
Email: abeliyke05@gmail.com
