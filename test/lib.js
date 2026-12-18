// Unbounce stand-in. Markup after Unbounce's published pages (.lp-pom-form > form > .lp-pom-form-field,
// hidden pageId / pageVariant); the runtime below is a stand-in: validation, an async post, then a
// confirmation dialog (form reset first) or a redirect. Bound before the listener.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const { JSDOM } = require('jsdom');
const here = (f) => path.join(__dirname, f);
const FILES = { '330': process.env.UB_OLD || here('fixtures/unbounce-form-tracker-v3.3.0.gtm.html'), '350': process.env.UB_NEW || here('../unbounce-form-tracker.gtm.html') };
const body = (f) => { const s = fs.readFileSync(f, 'utf8'); return s.slice(s.indexOf('<script>') + 8, s.lastIndexOf('</script>')).replace('window.EC_FORM_CONFIG = {', 'window.EC_FORM_CONFIG = window.EC_FORM_CONFIG || {'); };
const BODY = {}; for (const k of Object.keys(FILES)) if (fs.existsSync(FILES[k])) BODY[k] = body(FILES[k]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const PAGE = 'a1b2c3d4-0000-4000-8000-00000000abcd';

const field = (name, label, inner) => `<div class="lp-pom-form-field clearfix" id="container_${name}">${label ? `<label for="${name}" class="main lp-form-label">${label}</label>` : ''}${inner}</div>`;
const text = (o) => field(o.name, o.label, `<input type="${o.type || 'text'}" id="${o.name}" name="${o.name}" class="text form_elem_${o.name}" ${o.ph ? `placeholder="${o.ph}"` : ''} value="${o.value || ''}">`);
const radios = (name, label, opts) => field(name, label, opts.map((v) => `<div class="option"><input type="radio" id="${name}_${v}" name="${name}" value="${v}"><label for="${name}_${v}">${v}</label></div>`).join(''));

function formHtml(n, o) {
  const x = [];
  if (!o.noName) x.push(text({ name: 'first_name', label: 'First Name' }), text({ name: 'last_name', label: 'Last Name' }));
  x.push(text({ name: 'email', type: 'email', label: 'Email' }), text({ name: 'phone_number', type: 'tel', label: 'Phone' }));
  if (!o.noRadio) x.push(radios('service', 'Service', ['Roofing', 'Siding']));
  x.push(field('notes', 'Notes', '<textarea id="notes" name="notes" class="text"></textarea>'));
  (o.extra || []).forEach((e) => x.push(text(e)));
  if (o.formName) x.push('<input type="hidden" name="form_name" id="form_name" value="quote_request">');
  x.push(`<input type="hidden" name="pageId" value="${PAGE}"><input type="hidden" name="pageVariant" value="a">`);
  const btn = `<button type="submit" class="lp-element lp-pom-button" id="lp-pom-button-${n}"><span class="label">Get a quote</span></button>`;
  return `<div class="lp-element lp-pom-form" id="lp-pom-form-${n}"><form action="" method="POST" novalidate>${x.join('')}${btn}</form></div>`;
}

function installRuntime(w) {
  const R = w.__ub = { mode: 'dialog', invalid: null, delay: 10, reset: true, html5: true, posts: 0 };
  const clearErr = (f) => f.querySelectorAll('label.error').forEach((e) => e.remove());
  R.submit = (f) => {
    clearErr(f);
    if (R.invalid && R.invalid.length) {
      R.invalid.forEach((n) => { const el = f.querySelector(`[name="${n}"]`); if (R.html5) el.dispatchEvent(new w.Event('invalid', { cancelable: true }));
        const l = w.document.createElement('label'); l.className = 'error'; l.setAttribute('for', n); l.textContent = 'This field is required.'; el.closest('.lp-pom-form-field').appendChild(l); });
      return;
    }
    setTimeout(() => {
      R.posts++;
      if (R.mode === 'reject') return;
      if (R.mode === 'redirect') { R.redirected = true; return; }
      if (R.reset) f.reset();
      const d = w.document.createElement('div'); d.className = 'ub-confirmation-dialog'; d.textContent = 'Thanks!'; f.parentNode.appendChild(d);
    }, R.delay);
  };
  w.document.addEventListener('click', (e) => { const b = e.target.closest('.lp-pom-form button[type="submit"]'); if (b) { e.preventDefault(); R.submit(b.closest('form')); } });
  w.document.addEventListener('keydown', (e) => { const t = e.target; if (e.key === 'Enter' && t.tagName === 'INPUT' && t.closest('.lp-pom-form form')) { e.preventDefault(); R.submit(t.closest('form')); } });
}
async function makeDom(ver, cfg, o) {
  o = o || {}; let html;
  if (o.empty) html = '<p>Thanks</p>';
  else { html = formHtml(1, o); if (o.twoForms) html += formHtml(2, Object.assign({}, o, o.second)); }
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${html}</body></html>`, { url: o.url || 'https://example.com/contact', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  if (o.wrapped) w.document.querySelectorAll('.lp-pom-form form').forEach((d) => { const f = w.document.createElement('form'); f.className = 'wc_form_test'; d.parentNode.insertBefore(f, d); f.appendChild(d); });  // call-tracking scripts do this
  Object.defineProperty(w.HTMLElement.prototype, 'offsetParent', { configurable: true, get() { if (!w.document.body.contains(this)) return null; for (let e = this; e && e !== w.document.body; e = e.parentElement) if (w.getComputedStyle(e).display === 'none') return null; return w.document.body; } });
  Object.defineProperty(w, 'crypto', { value: crypto.webcrypto, configurable: true }); w.TextEncoder = TextEncoder;
  if (o.storage) { if (o.storage.local) w.localStorage.setItem('ec_unbounce_form_data', o.storage.local); if (o.storage.session) w.sessionStorage.setItem('ec_unbounce_form_data', o.storage.session); if (o.storage.dedupe) w.sessionStorage.setItem('ec_form_dedupe', o.storage.dedupe); }
  w.dataLayer = []; w.EC_FORM_CONFIG = JSON.parse(JSON.stringify(cfg || {}));
  const consent = o.consent; w.EC_FORM_CONSENT_CHECK = () => consent || true;
  installRuntime(w); w.eval(BODY[ver]); await sleep(30); return dom;
}
const V = { first_name: 'Janet', last_name: 'Tester', email: 'Janet.Tester@Example.com', phone_number: '(555) 201-3344', service: 'Roofing', notes: 'Need a quote for the porch' };
const root = (w, form) => form || w.document.querySelector('.lp-pom-form form');
async function fill(w, names, form, vals) {
  for (const n of names) {
    const v = (vals && vals[n]) || V[n]; const r = root(w, form);
    const el = r.querySelector(`[name="${n}"][type="radio"]`) ? r.querySelector(`[name="${n}"][value="${v}"]`) : r.querySelector(`[name="${n}"]`);
    el.dispatchEvent(new w.Event('focusin', { bubbles: true }));
    if (el.type === 'radio' || el.type === 'checkbox') { el.checked = true; ['click', 'input', 'change'].forEach((t) => el.dispatchEvent(new w.Event(t, { bubbles: true }))); continue; }
    el.value = v; ['input', 'change', 'blur'].forEach((t) => el.dispatchEvent(new w.Event(t, { bubbles: t !== 'blur' })));
  }
  await sleep(5);
}
const focus = (w, n, form) => root(w, form).querySelector(`[name="${n}"]`).dispatchEvent(new w.Event('focusin', { bubbles: true }));
const click = (w, sel, form) => (form || w.document).querySelector(sel).dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
async function submit(w, o, form) { Object.assign(w.__ub, { mode: 'dialog', invalid: null }, o || {}); click(w, 'button[type="submit"]', root(w, form)); await sleep(45); }
async function enter(w, name, o, form) { Object.assign(w.__ub, { mode: 'dialog', invalid: null }, o || {}); root(w, form).querySelector(`[name="${name}"]`).dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await sleep(45); }
const ev = (w, n) => w.dataLayer.filter((e) => e && e.event === n);
const succ = (w) => ev(w, 'unbounce_form_success'), failed = (w) => ev(w, 'unbounce_form_failed'), aband = (w) => ev(w, 'unbounce_form_abandon');
const pagehide = (w) => w.dispatchEvent(new w.Event('pagehide'));
const vis = (w, s) => { Object.defineProperty(w.document, 'visibilityState', { value: s, configurable: true }); w.document.dispatchEvent(new w.Event('visibilitychange')); };
module.exports = { BODY, FILES, PAGE, V, sleep, sha, makeDom, fill, focus, click, submit, enter, ev, succ, failed, aband, pagehide, vis, root };
