// UFT v3.5.0 shared abandonment tests (Step 3, tests 14-24). jsdom.
// Usage from a platform harness:
//   const runAbandonTests = require('./abandon-tests-3.5.0.js');
//   await runAbandonTests(adapter, check);
// adapter: prefix, newVer/oldVer, base, makeDom(ver, cfg, opts{twoForms,multiStep,consent,url}),
//   fill(w,names,form?), focus(w,name,form?), submitSuccess(w,form?), submitError(w,names,form?),
//   submitPending(w,form?), keyOf(name), formId(form?), names, total, values, status(w),
//   multiStep{next(w)} (may be async; awaited since the Gravity Forms rollout),
//   iframe{start(w)}, routeChange(w) (all optional).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function runAbandonTests(A, check) {
  const EV = A.prefix + '_form_abandon';
  const ab = (w) => w.dataLayer.filter((e) => e && e.event === EV);
  const succ = (w) => w.dataLayer.filter((e) => e && e.event === A.prefix + '_form_success');
  const cfg = (extra) => Object.assign({}, A.base, extra || {});
  const hide = (w) => {
    Object.defineProperty(w.document, 'visibilityState', { value: 'hidden', configurable: true });
    w.document.dispatchEvent(new w.Event('visibilitychange'));
  };
  const show = (w) => {
    Object.defineProperty(w.document, 'visibilityState', { value: 'visible', configurable: true });
    w.document.dispatchEvent(new w.Event('visibilitychange'));
  };
  const pagehide = (w) => w.dispatchEvent(new w.Event('pagehide'));
  const valueRe = new RegExp(Object.values(A.values).map((v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');
  const NO_CONTACT = /ec_(name|first_name|last_name|company|street|city|region|postal_code|country|email|phone)|_sha256|ec_raw_fields/;

  // 14. two fields filled, third focused, pagehide
  {
    const d = await A.makeDom(A.newVer, cfg());
    const w = d.window;
    await A.fill(w, A.names.slice(0, 2));
    await sleep(1100);
    A.focus(w, A.names[2]);
    pagehide(w);
    const a = ab(w);
    const p = a[0];
    check('14 one abandon on pagehide', a.length === 1, a);
    check('14 event first, stage before_submit, detection pagehide', p && Object.keys(p)[0] === 'event' && p.ec_abandon_stage === 'before_submit' && p.ec_detection_method === 'pagehide', p);
    check('14 abandon field = focused third field', p && p.ec_abandon_field === A.keyOf(A.names[2]), p && p.ec_abandon_field);
    check('14 completed 2, total ' + A.total, p && p.ec_fields_completed === 2 && p.ec_fields_total === A.total, p);
    check('14 time on form is a whole number >= 1', p && Number.isInteger(p.ec_time_on_form_s) && p.ec_time_on_form_s >= 1, p && p.ec_time_on_form_s);
    check('14 form_id and lean (no ec_tracker_version)', p && p.form_id === A.formId() && !('ec_tracker_version' in p) && !('ec_form_step' in p), p);
    console.log('   abandon payload:', JSON.stringify(p));
  }
  // 15. focus only
  {
    const d = await A.makeDom(A.newVer, cfg());
    A.focus(d.window, A.names[0]); pagehide(d.window);
    check('15 focus only: no abandon', ab(d.window).length === 0);
  }
  // 16. success then pagehide; success payload identical with trackAbandon:false
  {
    const run = async (extra) => {
      const d = await A.makeDom(A.newVer, cfg(extra)); const w = d.window;
      await A.fill(w, A.names); await A.submitSuccess(w); pagehide(w);
      return w;
    };
    const w1 = await run({}), w2 = await run({ trackAbandon: false });
    check('16 success then pagehide: no abandon', ab(w1).length === 0);
    const strip = (o) => { const c = JSON.parse(JSON.stringify(o || {})); ['ec_event_id', 'ec_time_to_submit_s', 'ec_fast_submit', 'gtm.uniqueEventId'].forEach((k) => delete c[k]); return c; };
    check('16 success payload same with trackAbandon false', JSON.stringify(strip(succ(w1)[0])) === JSON.stringify(strip(succ(w2)[0])), [strip(succ(w1)[0]), strip(succ(w2)[0])]);
  }
  // 17. submit, pending outcome (redirect), pagehide inside submit window
  {
    const run = async (ver, extra) => {
      const d = await A.makeDom(ver, cfg(extra)); const w = d.window;
      await A.fill(w, A.names); await A.submitPending(w); pagehide(w);
      return w;
    };
    const w = await run(A.newVer, {});
    check('17 pending submit: no abandon', ab(w).length === 0);
    const o = await run(A.oldVer, {});
    const sNew = succ(w).map((e) => e.ec_detection_method), sOld = succ(o).map((e) => e.ec_detection_method);
    check('17 inferred success unchanged vs old build', JSON.stringify(sNew) === JSON.stringify(sOld), [sNew, sOld]);
  }
  // 18. validation error then pagehide
  {
    const d = await A.makeDom(A.newVer, cfg()); const w = d.window;
    await A.fill(w, A.names.slice(0, 2));
    await A.submitError(w, [A.names[2]]);
    const failedBefore = JSON.stringify(w.dataLayer.filter((e) => e && e.event === A.prefix + '_form_failed'));
    pagehide(w);
    const p = ab(w)[0];
    check('18 error then pagehide: abandon after_error', p && p.ec_abandon_stage === 'after_error', p);
    check('18 failed event fired once and unchanged', JSON.parse(failedBefore).length === 1 && JSON.stringify(w.dataLayer.filter((e) => e && e.event === A.prefix + '_form_failed')) === failedBefore);
  }
  // 19. no values or contact data in any mode
  for (const mode of ['plain', 'hashed', 'none']) {
    const d = await A.makeDom(A.newVer, cfg({ piiMode: mode, rawFields: true, payload: 'full' })); const w = d.window;
    await A.fill(w, A.names.slice(0, 3)); await sleep(80); pagehide(w);
    const p = ab(w)[0]; const js = JSON.stringify(p || {});
    check(`19 [${mode}] abandon has no values, contact keys, hashes, raw fields`, !!p && !valueRe.test(js) && !NO_CONTACT.test(Object.keys(p).join(',')), js);
  }
  // 20. visibilitychange
  {
    const d = await A.makeDom(A.newVer, cfg()); const w = d.window;
    await A.fill(w, A.names.slice(0, 2));
    hide(w); hide(w); pagehide(w);
    const a = ab(w);
    check('20 hidden: one abandon, visibility_hidden', a.length === 1 && a[0].ec_detection_method === 'visibility_hidden', a);
    show(w); await A.fill(w, A.names); await A.submitSuccess(w);
    const s = succ(w)[0];
    check('20 resumed success carries ec_resumed:true', s && s.ec_resumed === true, s);
    check('20 no second abandon after resume', ab(w).length === 1);
    const d2 = await A.makeDom(A.newVer, cfg({ abandonOnHidden: false })); const w2 = d2.window;
    await A.fill(w2, A.names.slice(0, 2)); hide(w2);
    check('20 abandonOnHidden:false: hidden fires nothing', ab(w2).length === 0);
    pagehide(w2);
    check('20 abandonOnHidden:false: pagehide fires', ab(w2).length === 1 && ab(w2)[0].ec_detection_method === 'pagehide');
    const d3 = await A.makeDom(A.newVer, cfg()); const w3 = d3.window;
    await A.fill(w3, A.names); await A.submitSuccess(w3);
    check('20 plain success has no ec_resumed', succ(w3)[0] && !('ec_resumed' in succ(w3)[0]));
  }
  // 21. two forms, one started
  {
    const d = await A.makeDom(A.newVer, cfg(), { twoForms: true }); const w = d.window;
    const forms = A.forms ? A.forms(w) : w.document.querySelectorAll("form");
    await A.fill(w, A.names.slice(0, 2), forms[1]); pagehide(w);
    const a = ab(w);
    check('21 two forms: one abandon, for the started form', a.length === 1 && a[0].form_id === A.formId(forms[1]), a.map((e) => e.form_id));
  }
  // 22. consent denied / trackAbandon false
  {
    const d = await A.makeDom(A.newVer, cfg(), { consent: { analytics: false, pii: false } }); const w = d.window;
    await A.fill(w, A.names.slice(0, 2)); pagehide(w);
    check('22 analytics denied: no abandon', ab(w).length === 0);
    const d2 = await A.makeDom(A.newVer, cfg({ trackAbandon: false })); const w2 = d2.window;
    await A.fill(w2, A.names.slice(0, 2)); pagehide(w2); hide(w2);
    const st = A.status(w2);
    check('22 trackAbandon:false: no abandon, nothing registered', ab(w2).length === 0 && Array.isArray(st.abandon) && st.abandon.length === 0 && st.config.trackAbandon === false, st.abandon);
    const d3 = await A.makeDom(A.newVer, cfg()); const w3 = d3.window;
    await A.fill(w3, A.names.slice(0, 1));
    const st3 = A.status(w3);
    check('22 status shows per-form abandon state', st3.abandon.length >= 1 && st3.abandon[0].started === true && st3.abandon[0].fired === false && st3.abandon[0].stage === 'before_submit', st3.abandon);
  }
  // 23. multi-step / iframe
  if (A.multiStep) {
    const d = await A.makeDom(A.newVer, cfg(), { multiStep: true }); const w = d.window;
    await A.fill(w, A.names.slice(0, 2)); await A.multiStep.next(w); A.focus(w, A.names[3]); pagehide(w);
    const p = ab(w)[0];
    check('23 multi-step: ec_form_step = step left on (2)', p && p.ec_form_step === 2, p);
  } else console.log('   23 multi-step: not applicable');
  if (A.iframe) {
    const d = await A.makeDom(A.newVer, cfg(), { iframe: true }); const w = d.window;
    await A.iframe.start(w); pagehide(w);
    const p = ab(w)[0];
    check('23 iframe: (iframe) field, no counts', p && p.ec_abandon_field === '(iframe)' && !('ec_fields_total' in p) && !('ec_fields_completed' in p), p);
  } else console.log('   23 iframe: not applicable');
  // 24. SPA route change
  if (A.routeChange) {
    const d = await A.makeDom(A.newVer, cfg()); const w = d.window;
    await A.fill(w, A.names.slice(0, 2));
    w.history.replaceState({}, '', w.location.pathname + '?utm_source=x'); await sleep(50);
    check('24 query-only replaceState: no abandon', ab(w).length === 0);
    A.routeChange(w); await sleep(50);
    const p = ab(w)[0];
    check('24 path change: abandon spa_route', p && p.ec_detection_method === 'spa_route', w.dataLayer.map((e) => e.event));
  }
  // baseline: old build never pushes abandon
  {
    const d = await A.makeDom(A.oldVer, cfg()); const w = d.window;
    await A.fill(w, A.names.slice(0, 2)); hide(w); pagehide(w);
    check('baseline: old build pushes no abandon events', ab(w).length === 0);
  }
};
