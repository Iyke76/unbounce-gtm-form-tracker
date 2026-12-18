// Unbounce listener tests. Run: npm test
// Compares the current build with the v3.3.0 baseline in fixtures/ ("baseline" checks show the old behaviour).
const L = require('./lib.js'); const runAbandonTests = require('./abandon-tests.js');
const { V, PAGE, sleep, sha, makeDom, fill, submit, enter, ev, succ, failed, aband, pagehide, vis } = L;
let pass = 0, fail = 0;
const check = (n, ok, info) => { if (ok) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, info !== undefined ? JSON.stringify(info).slice(0, 900) : ''); } };
const C = { debug: false, rawFields: false }; const FULL = { debug: false, rawFields: true, payload: 'full', failedPayload: 'full', piiMode: 'plain', trackAbandon: false };
const ALL = Object.keys(V); const FID = PAGE + ':a';
const win = async (ver, cfg, o) => (await makeDom(ver, Object.assign({}, C, cfg), o)).window;
const PII = /janet|tester|5552013344|201-3344|porch/i; const CONTACT = /^ec_(name|first_name|last_name|company|street|city|region|postal_code|country|email|phone)/;
const norm = (p, drop) => { const c = JSON.parse(JSON.stringify(p || {})); ['ec_event_id', 'ec_tracker_version', 'ec_time_to_submit_ms', 'ec_time_to_submit_s', 'ec_fast_submit', 'ec_first_ts', 'ec_attribution'].concat(drop || []).forEach((k) => delete c[k]); return JSON.stringify(Object.keys(c).sort().map((k) => [k, c[k]])); };
const TY = 'https://example.com/thank-you';
const store = (w) => ({ local: w.localStorage.getItem('ec_unbounce_form_data'), session: w.sessionStorage.getItem('ec_unbounce_form_data') });
const forms = (w) => w.document.querySelectorAll('.lp-pom-form form');
// 3.3.0 read the unticked "Siding" radio as the service value; 3.5.0 reads the ticked one (K3, checked separately)
const noSvc = (p) => { if (p && p.ec_raw_fields) delete p.ec_raw_fields.service; return p; };

(async () => {
  // 1. compat
  for (const [label, act, k] of [
    ['dialog', async (w) => { await fill(w, ALL); await sleep(100); await submit(w, { reset: false }); }, succ],
    ['redirect', async (w) => { await fill(w, ALL); await sleep(100); await submit(w, { mode: 'redirect' }); pagehide(w); }, succ],
    ['failed (HTML5 invalid)', async (w) => { await fill(w, ALL.slice(0, 2)); await sleep(100); await submit(w, { invalid: ['email'] }); }, failed],
  ]) {
    const a = await win('330', FULL), b = await win('350', FULL); await act(a); await act(b);
    const x = k(a)[0], y = k(b)[0];
    check('1 compat (full config): ' + label, !!x && k(a).length === 1 && k(b).length === 1 && norm(noSvc(x)) === norm(noSvc(y)), [norm(x), norm(y)]);
    check('1 no _hint in ec_raw_fields: ' + label, !JSON.stringify(y).includes('_hint'));
    check('1 no abandon event with trackAbandon false: ' + label, aband(b).length === 0);
  }
  { // compat with hashing
    const a = await win('330', Object.assign({}, FULL, { hashPii: true })), b = await win('350', Object.assign({}, FULL, { hashPii: true }));
    for (const w of [a, b]) { await fill(w, ALL); await sleep(120); await submit(w, { mode: 'redirect' }); pagehide(w); }
    check('1 compat with hashPii', norm(noSvc(succ(a)[0])) === norm(noSvc(succ(b)[0])) && !!succ(b)[0].ec_email_sha256, [succ(a)[0], succ(b)[0]]);
    check('2 event first; 3.3.0 had it later (baseline)', Object.keys(succ(b)[0])[0] === 'event' && Object.keys(succ(a)[0])[0] !== 'event');
  }
  { // 3 lean
    const w = await win('350', {}, {}); await fill(w, ALL); w.history.replaceState({}, '', '/contact?utm_source=x'); await submit(w); const p = succ(w)[0] || {};
    check('3 lean keeps the keys GTM reads', p.form_id === FID && p.form_cta === 'Get a quote' && p.form_position === 'top' && p.ec_detection_method === 'confirmation_render' && !!p.ec_last_source && p.form_platform === 'unbounce', p);
    check('3 lean drops attribution object, form_url, blanks, ms, version', !['ec_attribution', 'form_url', 'ec_time_to_submit_ms', 'ec_tracker_version', 'ec_company'].some((k) => k in p) && Object.values(p).every((v) => v !== '' && v !== null), p);
    check('3 contact values', p.ec_name === 'Janet Tester' && p.ec_email === 'janet.tester@example.com' && p.ec_phone === '+15552013344', p);
    console.log('   success payload:', JSON.stringify(p));
  }
  { // 4 hashed
    const cfg = { piiMode: 'hashed', rawFields: ['service', 'notes'] }; const w = await win('350', cfg, { formName: true }); await fill(w, ALL); await submit(w); await sleep(60); const p = succ(w)[0] || {};
    const noNotes = JSON.stringify(w.dataLayer).replace(/Need a quote for the porch/g, '');
    check('4 hashed: no plain contact data in the dataLayer', !PII.test(noNotes), noNotes.match(PII));
    check('4 hashed: email and phone hashes correct', p.ec_email_sha256 === sha('janet.tester@example.com') && p.ec_phone_sha256 === sha('+15552013344'), p);
    check('4 hashed: allowlist exact', JSON.stringify(Object.keys(p.ec_raw_fields || {}).sort()) === '["notes","service"]', p.ec_raw_fields);
    const st = store(w); check('4 hashed: localStorage empty, session copy has hashes and no contact data', !st.local && !!st.session && !PII.test(st.session.replace(/Need a quote for the porch/g, '')) && !!JSON.parse(st.session)._hashes, st);
    const m = await win('350', { piiMode: 'none' }); await fill(m, ALL); await submit(m); check('12 none: no contact data or hashes', succ(m).length === 1 && !PII.test(JSON.stringify(m.dataLayer)) && !/sha256/.test(JSON.stringify(m.dataLayer)));
  }
  // 5 failed events
  for (const cfg of [{}, { piiMode: 'hashed' }]) {
    const w = await win('350', cfg); await fill(w, ALL); await submit(w, { invalid: ['email', 'phone_number'] }); const p = failed(w)[0] || {};
    check('5 failed minimal ' + JSON.stringify(cfg), Object.keys(p)[0] === 'event' && !Object.keys(p).some((k) => CONTACT.test(k) || /sha256|raw_fields/.test(k)) && p.ec_detection_method === 'invalid_event' && p.form_id === FID, p);
  }
  { const w = await win('350', { failedPayload: 'full' }); await fill(w, ['email']); await submit(w, { invalid: ['phone_number'] }); check('5 failedPayload full restores the email', (failed(w)[0] || {}).ec_email === 'janet.tester@example.com'); }
  { const w = await win('350'); await fill(w, ALL); check('6 plain mode keeps the localStorage copy', /janet/i.test(store(w).local || '')); }
  // 7 / 20 thank-you recall and K4
  for (const mode of ['plain', 'hashed', 'none']) for (const tab of [true, false]) {
    const cfg = { piiMode: mode, strictSuccess: true }; const w = await win('350', cfg); await fill(w, ALL.slice(0, 2)); if (tab) { vis(w, 'hidden'); vis(w, 'visible'); } await fill(w, ALL); await sleep(60); await submit(w, { mode: 'redirect' }); pagehide(w);
    const t = await win('350', cfg, { empty: true, url: TY, storage: store(w) }); await sleep(60); const p = succ(t)[0] || {};
    check(`7/20 K4 [${mode}] thank-you recall, tab switch ${tab}`, succ(w).length === 0 && p.ec_detection_method === 'stored_recall' && p.form_id === FID && (tab ? p.ec_resumed === true : !('ec_resumed' in p)) && !('form_url' in p) && (mode === 'plain' ? p.ec_email === 'janet.tester@example.com' : !PII.test(JSON.stringify(t.dataLayer))) && (mode !== 'hashed' || p.ec_email_sha256 === sha('janet.tester@example.com')), p);
  }
  { const w = await win('330', { strictSuccess: true }); await fill(w, ALL.slice(0, 2)); vis(w, 'hidden'); vis(w, 'visible'); await fill(w, ALL); await submit(w, { mode: 'redirect' }); pagehide(w); const t = await win('330', {}, { empty: true, url: TY, storage: store(w) }); check('7/20 K4 baseline: 3.3.0 has no ec_resumed', succ(t).length === 1 && !('ec_resumed' in succ(t)[0])); }
  { const w = await win('350', FULL); await fill(w, ALL); await submit(w, { mode: 'redirect' }); const t = await win('350', FULL, { empty: true, url: TY, storage: store(w) }); check('7 payload full keeps form_url', (succ(t)[0] || {}).form_url === 'https://example.com/contact'); }
  { // 7b K1
    const w = await win('350'); await fill(w, ALL); const st = store(w); const t = await win('350', {}, { empty: true, url: TY, storage: st }); check('7b K1: typed but never submitted is not recalled', succ(t).length === 0);
    const o = await win('330', {}, { empty: true, url: TY, storage: st }); check('7b K1 baseline: 3.3.0 recalls it', succ(o).length === 1);
    const go = async (ver) => { const x = await win(ver, {}, { twoForms: true, second: { noRadio: true } }); const f = forms(x); await fill(x, ALL, f[0]); await submit(x, { mode: 'redirect' }, f[0]); await submit(x, { reset: false }, f[1]); return x; };
    const two = await go('350'); const s = succ(two).filter((e) => e.form_index === 2)[0];
    check('7b K1: form 2 without values still pushes its own success, with no data of form 1', s && s.form_id === FID && s.form_position === 'footer' && !Object.keys(s).some((k) => CONTACT.test(k)), succ(two));
  }
  { // 7c K3: the form is reset before the confirmation; unticked radios are no values
    const w = await win('350'); await fill(w, ALL); await submit(w); const p = succ(w)[0] || {};
    check('7c K3: success after a reset keeps the contact data', p.ec_email === 'janet.tester@example.com' && p.ec_name === 'Janet Tester', p);
    const o = await win('330'); await fill(o, ALL); await submit(o); const q = succ(o)[0] || {};
    check('7c K3 baseline: 3.3.0 lost the contact data (unticked radios kept the form looking filled)', !q.ec_email, q);
    const r = await win('350', { rawFields: true }); await fill(r, ALL); await submit(r, { reset: false }); check('7c ticked radio is the value', succ(r)[0].ec_raw_fields.service.value === 'Roofing', succ(r)[0].ec_raw_fields);
    const r0 = await win('330', { rawFields: true }); await fill(r0, ALL); await submit(r0, { reset: false }); check('7c baseline: 3.3.0 read the unticked Siding', succ(r0)[0].ec_raw_fields.service.value === 'Siding');
    const e = await win('350'); await fill(e, ALL); await enter(e, 'email', { mode: 'redirect' }); e.document.querySelector('[name=email]').dispatchEvent(new e.Event('blur')); pagehide(e); check('7c Enter-key submit is a submit (pagehide success with data)', succ(e).length === 1 && succ(e)[0].ec_email === 'janet.tester@example.com' && succ(e)[0].ec_submit_attempt === 1, succ(e));
    const eo = await win('330'); await fill(eo, ALL); await enter(eo, 'email', { mode: 'redirect' }); pagehide(eo); check('7c baseline: 3.3.0 missed the Enter-key submit', succ(eo).length === 0);
  }
  { // 8
    const w = await win('350', { rawFields: true }, { twoForms: true }); const f = forms(w); await fill(w, ALL, f[0]); await submit(w, {}, f[0]); await fill(w, ['email'], f[1], { email: 'second@example.com' }); const before = w.dataLayer.length; await submit(w, {}, f[1]);
    const r = w.dataLayer.slice(before).filter((e) => !e.event)[0] || {}; check('8 stale keys cleared before the second success', ['ec_name', 'ec_phone', 'ec_raw_fields'].every((k) => k in r && r[k] === undefined) && succ(w).length === 2, Object.keys(r));
  }
  { // 9
    const c = { consent: { analytics: true, pii: false }, extra: [{ name: 'city', label: 'City' }] }; const w = await win('350', { rawFields: true }, c); const o = await win('330', { rawFields: true }, c);
    for (const x of [w, o]) { await fill(x, ALL.concat('city'), null, { city: 'Austin' }); await submit(x, { reset: false }); }
    check('9 PII consent denied: nothing left', !Object.keys(succ(w)[0]).some((k) => CONTACT.test(k) || /raw/.test(k)) && succ(w)[0].ec_pii_redacted === true, succ(w)[0]); check('9 baseline: 3.3.0 leaked name parts and city', succ(o)[0].ec_first_name === 'Janet' && succ(o)[0].ec_city === 'Austin', succ(o)[0]);
  }
  { // 10 / 10b
    const ex = { noName: true, extra: [{ name: 'api_key', value: 'SECRETkey' }] }; const w = await win('350', { rawFields: true }, ex); await fill(w, ['email']); await submit(w); check('10 API key never pushed or used as a name', !/SECRETkey/.test(JSON.stringify(w.dataLayer)));
    const K = { noName: true, extra: [{ name: 'roof_type', label: 'Roof Type' }] }; const a = await win('350', {}, K), b = await win('330', {}, K); for (const x of [a, b]) { await fill(x, ['email', 'roof_type'], null, { roof_type: 'Shingle' }); await submit(x, { reset: false }); }
    check('10b K5: Roof Type is not a name', !('ec_name' in succ(a)[0]), succ(a)[0]); check('10b K5 baseline', succ(b)[0].ec_name === 'Shingle', succ(b)[0]);
    const run = async (extra, vals) => { const x = await win('350', {}, { noName: true, extra }); await fill(x, ['email'].concat(extra.map((e) => e.name)), null, vals); await submit(x, { reset: false }); return succ(x)[0]; };
    let p = await run([{ name: 'homeowner_name', label: 'Homeowner Name' }, { name: 'project_location', label: 'Project Location' }], { homeowner_name: 'Ann Lee', project_location: 'Back porch' }); check('10b K5: name field plus Project Location = the name only', p.ec_name === 'Ann Lee', p);
    p = await run([{ name: 'best_number', label: 'Best number to reach you' }], { best_number: '(555) 201-9999' }); check('10b K5: phone typed into a text field is still the phone', /5552019999/.test(p.ec_phone || ''), p);
    p = await run([{ name: 'your_name', label: '' }], { your_name: 'Ann Lee' }); check('10b K5: a field ID that says name, no label, is still the name', p.ec_name === 'Ann Lee', p);
    p = await run([{ name: 'field_3', label: '', ph: 'Roof Type' }], { field_3: 'Shingle' }); check('10b K5: placeholder counts as the label', !p.ec_name, p);
  }
  { const w = await win('350', { rawFields: true }, { formName: true }); await fill(w, ALL); await submit(w); check('11 form_name from the Hidden field', succ(w)[0].form_name === 'quote_request' && succ(w)[0].ec_name === 'Janet Tester', succ(w)[0]);
    const n = await win('350', { formNameField: '' }, { formName: true }); await fill(n, ALL); await submit(n); check('11 formNameField empty: no form_name', !('form_name' in succ(n)[0])); }
  { const w = await win('350', {}, {}); await fill(w, ['email']); const i = ev(w, 'ec_form_interaction')[0] || {}; await sleep(1400); const h = ev(w, 'ec_tracker_initialized')[0] || {}; check('13 heartbeat', h.ec_tracker_version === w._ec_unbounce_tracker_version && h.ec_pii_mode === 'plain' && h.ec_abandon === true, h); check('13 interaction: event first, lean', Object.keys(i)[0] === 'event' && !('form_url' in i) && i.form_id === FID, i); check('13 version 3.5.0', w._ec_unbounce_tracker_version === '3.5.0'); }

  // Unbounce fixes
  for (const html5 of [true, false]) {
    const go = async (ver) => { const w = await win(ver); await fill(w, ALL.slice(0, 2)); await submit(w, { invalid: ['email'], html5 }); pagehide(w); return w; }; const w = await go('350'), o = await go('330');
    check(`U1 error then leave: no success (HTML5 events ${html5})`, succ(w).length === 0 && failed(w).length === (html5 ? 1 : 0), [succ(w), failed(w).length]);
    check(`U1 error then leave: abandon after_error (HTML5 events ${html5})`, aband(w).length === 1 && aband(w)[0].ec_abandon_stage === 'after_error', aband(w));
    check(`U1 baseline: 3.3.0 failed ${html5 ? 'once' : 'never'} and still counted a lead`, failed(o).length === (html5 ? 1 : 0) && succ(o).length === 1);
  }
  { const r = await win('350'); await fill(r, ALL.slice(0, 2)); await submit(r, { invalid: ['email'], html5: false }); await fill(r, ALL); await submit(r, { mode: 'redirect' }); pagehide(r); check('U2 fix and resubmit, redirect: one success, attempt 2, no abandon', succ(r).length === 1 && succ(r)[0].ec_submit_attempt === 2 && aband(r).length === 0, succ(r));
    const q = await win('350'); await fill(q, ALL.slice(0, 2)); await submit(q, { invalid: ['email'], html5: false }); await fill(q, ALL); await submit(q); check('U2 fix and resubmit, dialog: one success with data', succ(q).length === 1 && succ(q)[0].ec_email === 'janet.tester@example.com', succ(q)); }
  { const go = async (ver) => { const w = await win(ver, {}, { wrapped: true }); await fill(w, ALL.slice(0, 2)); await submit(w, { invalid: ['email'] }); pagehide(w); return w; }; const w = await go('350'), o = await go('330');
    check('U3 wrapped form: one failed and one abandon event', failed(w).length === 1 && aband(w).length === 1 && w._ecFormTrackers.unbounce.status().formsAttached === 1, [failed(w).length, aband(w).length]); check('U3 baseline: 3.3.0 attached twice', o._ecFormTrackers.unbounce.status().formsAttached === 2, o._ecFormTrackers.unbounce.status().formsAttached); }
  { const w = await win('350'); const t = w.document.createElement('input'); t.type = 'text'; t.name = 'wc-how-to-help'; t.setAttribute('tabindex', '-1'); forms(w)[0].appendChild(t); await fill(w, ['email']); pagehide(w); check('U4 a spam-trap input is not counted', aband(w)[0].ec_fields_total === 6, aband(w)); }
  { const w = await win('350'); await fill(w, ALL); await submit(w, { mode: 'reject' }); pagehide(w); const o = await win('330'); await fill(o, ALL); await submit(o, { mode: 'reject' }); pagehide(o); check('U5 no reply from Unbounce, then leave: same inferred pagehide success as 3.3.0', succ(w).length === 1 && succ(o).length === 1 && succ(w)[0].ec_detection_method === 'pagehide' && aband(w).length === 0); }

  await runAbandonTests({
    prefix: 'unbounce', newVer: '350', oldVer: '330', base: C, makeDom, names: ALL, total: 6, values: V, fill, focus: L.focus, keyOf: (n) => n,
    forms, formId: () => FID,
    submitSuccess: (w, f) => submit(w, {}, f), submitError: (w, n, f) => submit(w, { invalid: n }, f), submitPending: (w, f) => submit(w, { mode: 'redirect' }, f),
    status: (w) => w._ecFormTrackers.unbounce.status(), routeChange: (w) => w.history.pushState({}, '', '/other'),
  }, check);
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
