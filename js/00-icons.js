// ─── ORBIS icon library (Simon, 8 Dec 2026) ───
// Loaded first. One bespoke line set for the whole platform: 24px grid, 1.6 stroke,
// round ends, drawn in the text colour; most carry ONE teal "body" (class ac), the
// same idea as the three bodies in the ORBIS mark. fc = filled in the text colour.
//   ico(name[, extraClass])  → inline <svg class="ci">   (sbIco = the sidebar's alias)
//   Emoji/glyphs in the page are swapped for these automatically (EMOJI_ICONS below),
//   so old code and new code look the same. Mark an element class="no-ico" to keep
//   emoji as typed (e.g. text that gets copied into an email).
const ICON_PATHS={
  'received':'<path d="M3.5 13.5H8l1.5 2.5h5l1.5-2.5h4.5"/><path d="M3.5 13.5v4A2.5 2.5 0 0 0 6 20h12a2.5 2.5 0 0 0 2.5-2.5v-4"/><path d="M12 6.2v5M9 8.6l3 3 3-3"/><circle class="ac" cx="12" cy="3.6" r="1.7"/>',
  'outgoing':'<path d="M3.5 13.5H8l1.5 2.5h5l1.5-2.5h4.5"/><path d="M3.5 13.5v4A2.5 2.5 0 0 0 6 20h12a2.5 2.5 0 0 0 2.5-2.5v-4"/><path d="M12 9.2V4.4M9 7l3-3 3 3"/><circle class="ac" cx="12" cy="11.4" r="1.6"/>',
  'hires-pipeline':'<path d="M4.8 16H3.5v-2.4c0-.7.4-1.3 1-1.6l1.6-.7 2-3.3a2 2 0 0 1 1.7-1h5a2 2 0 0 1 1.6.8l2.6 3.4 1.7.5c.7.2 1.2.9 1.2 1.6V16h-1M9.2 16h5.6M8 11h10.4"/><circle cx="7" cy="16.3" r="2.2"/><circle class="ac" cx="17" cy="16.3" r="2.3"/>',
  'hires-dashboard':'<path d="M3.5 20h17"/><rect x="5" y="13" width="3" height="7" rx="1"/><rect x="10.5" y="9.5" width="3" height="10.5" rx="1"/><rect x="16" y="11.5" width="3" height="8.5" rx="1"/><circle class="ac" cx="12" cy="5" r="1.8"/>',
  'hires-recharge':'<path d="M15.2 7.6a3.2 3.2 0 0 0-5.8 1.9V18M7 13.4h5.6M7 18h9.5"/><circle class="ac" cx="18.2" cy="5.6" r="1.8"/>',
  'movements':'<path d="M2.5 13h11.5M4 13l1.3-2.3a1.5 1.5 0 0 1 1.3-.8h3.9a1.5 1.5 0 0 1 1.2.6L13.2 13M2.5 13v3.3H5M9 16.3h6M14 16.3V7.8h3.4a1.6 1.6 0 0 1 1.3.7l1.6 2.4c.2.3.2.6.2.9v4.5h-1.3"/><circle cx="7" cy="16.6" r="2"/><circle class="ac" cx="17" cy="16.6" r="2.1"/>',
  'claims':'<path d="M12 3.5 5 6.2v5.3c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6.2Z"/><path d="M12 8.2v4.6"/><circle class="ac" cx="12" cy="16" r="1.4"/>',
  'fines':'<path d="M3.8 7.5A1.5 1.5 0 0 1 5.3 6h13.4a1.5 1.5 0 0 1 1.5 1.5v2.2a2.3 2.3 0 0 0 0 4.6v2.2a1.5 1.5 0 0 1-1.5 1.5H5.3a1.5 1.5 0 0 1-1.5-1.5v-2.2a2.3 2.3 0 0 0 0-4.6Z"/><path d="M16 7.5v1.2M16 11.4v1.2M16 15.3v1.2"/><circle cx="10.2" cy="12" r="3"/><circle class="ac" cx="10.2" cy="12" r="1.3"/>',
  'supplier-replies':'<rect x="3" y="7" width="15" height="11.5" rx="2"/><path d="m3.7 8.4 6.8 4.9 6.8-4.9"/><circle class="ac" cx="19.6" cy="6.2" r="2.2"/>',
  'whatsapp':'<path d="M20.2 11.3c0 3.9-3.7 7-8.2 7-1.2 0-2.3-.2-3.3-.6L4.5 19l1.1-3.5C4.6 14.3 4 12.9 4 11.3c0-3.9 3.6-7 8-7s8.2 3.1 8.2 7Z"/><circle class="fc" cx="8.4" cy="11.3" r="1"/><circle class="ac" cx="12" cy="11.3" r="1.35"/><circle class="fc" cx="15.6" cy="11.3" r="1"/>',
  'accounts':'<path d="M5 20V5.5A1.5 1.5 0 0 1 6.5 4h7A1.5 1.5 0 0 1 15 5.5V20M15 10h3a1.5 1.5 0 0 1 1.5 1.5V20M3.5 20h17M8.5 8h3M8.5 11.5h3M8.5 15h3"/><circle class="ac" cx="17.2" cy="14.6" r="1.4"/>',
  'contacts':'<circle cx="11" cy="8.4" r="3.6"/><path d="M4.2 19.8c.8-3.4 3.5-5.5 6.8-5.5s6 2.1 6.8 5.5"/><circle class="ac" cx="18.4" cy="5.4" r="1.8"/>',
  'vehicles':'<path d="m5.2 11.5 1.5-4.2a2 2 0 0 1 1.9-1.4h6.8a2 2 0 0 1 1.9 1.4l1.5 4.2"/><path d="M4 17.5v-4.2a1.8 1.8 0 0 1 1.8-1.8h12.4a1.8 1.8 0 0 1 1.8 1.8v4.2ZM6 17.5v2M18 17.5v2M6.8 14.5h1.6M15.6 14.5h1.6"/><circle class="ac" cx="12" cy="14.5" r="1.4"/>',
  'orders':'<path d="M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8Z"/><path d="M14 3.5V8h4.5M8.8 12.5h6.4M8.8 16h3.6"/><circle class="ac" cx="15.6" cy="16" r="1.4"/>',
  'fleet':'<path d="M4.5 20 10.2 4.5M19.5 20 13.8 4.5M12 18.6v1.6M12 10v1.4M12 6v.8"/><circle class="ac" cx="12" cy="14.6" r="1.7"/>',
  'crm-dashboard':'<circle cx="12" cy="12" r="7.8"/><path d="M12 12V4.2M12 12l6.7 4"/><circle class="ac" cx="12" cy="12" r="1.8"/>',
  'choice-lists':'<path d="M10 7h9.5M10 12h9.5M10 17h6"/><circle class="ac" cx="5.8" cy="7" r="1.7"/><circle cx="5.8" cy="12" r="1.6"/><circle cx="5.8" cy="17" r="1.6"/>',
  'mileage':'<path d="M5 17a8 8 0 1 1 14 0M8.5 19.5h7M12 14l3.6-4.6M6.6 12.2l1.1.4M12 6.8v1.2M17.4 12.2l-1.1.4"/><circle class="ac" cx="12" cy="14" r="1.8"/>',
  'onboarding':'<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M5.7 16.2c.5-1.5 1.5-2.3 2.8-2.3s2.3.8 2.8 2.3M14 10.2h4M14 13.6h2.6"/><circle class="ac" cx="8.5" cy="10.4" r="1.9"/>',
  'licence-checks':'<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M6.5 10h5M6.5 13.6h3.4"/><path class="acs" d="m13.6 12.3 1.9 1.9 3.4-3.7"/>',
  'users':'<circle cx="8" cy="15.5" r="4"/><path d="M10.9 12.6 19.5 4M16.4 7.1l2.4 2.4M14.3 9.2l1.8 1.8"/><circle class="ac" cx="8" cy="15.5" r="1.5"/>',
  'reconciliation':'<path d="M4 8h14M15 5l3 3-3 3M20 16H6M9 13l-3 3 3 3"/><circle class="ac" cx="12" cy="12" r="1.4"/>',
  'sage':'<path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H19v13.5H6.5A1.5 1.5 0 0 0 5 19M5 5.5V19a1.5 1.5 0 0 0 1.5 1.5H19v-3"/><circle class="ac" cx="14.5" cy="8.6" r="1.5"/>',
  'gocardless':'<path d="M19 12a7 7 0 0 1-12 4.9M5 12a7 7 0 0 1 12-4.9M17.4 3.8v3.4H14M6.6 20.2v-3.4H10"/><circle class="ac" cx="12" cy="12" r="1.5"/>',
  'customise':'<path d="M12 4a8 8 0 0 0 0 16c1.1 0 1.6-.8 1.3-1.7-.4-1.1.3-2.3 1.5-2.3H17a3 3 0 0 0 3-3c0-5-3.6-9-8-9Z"/><circle class="fc" cx="8" cy="11" r="1.1"/><circle class="fc" cx="11.2" cy="7.7" r="1.1"/><circle class="ac" cx="15.4" cy="9" r="1.5"/>',
  'settings':'<circle cx="12" cy="12" r="7.5" stroke-width="2.6" stroke-dasharray="2.7 3.19" stroke-linecap="butt"/><circle cx="12" cy="12" r="5.6"/><circle class="ac" cx="12" cy="12" r="1.8"/>',
  // ── UI icons (same rules; accent only where it means something) ──
  'check':'<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  'x':'<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  'undo':'<path d="M8.5 5.5 4.5 9.5l4 4"/><path d="M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"/>',
  'refresh':'<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.6 4.4v4.3h-4.3"/>',
  'warning':'<path d="M10.7 4.8 3.4 17.6A1.5 1.5 0 0 0 4.7 20h14.6a1.5 1.5 0 0 0 1.3-2.4L13.3 4.8a1.5 1.5 0 0 0-2.6 0Z"/><path d="M12 9.5v4.2"/><circle class="fc" cx="12" cy="16.6" r="1.1"/>',
  'edit':'<path d="M15.2 5.3a2 2 0 0 1 2.9 0l.6.6a2 2 0 0 1 0 2.9L9 18.5l-4 1 1-4Z"/><path d="m13.5 7 3.5 3.5"/>',
  'attach':'<path d="m19 11.5-7 7a4.5 4.5 0 0 1-6.4-6.4l7.4-7.4a3 3 0 0 1 4.2 4.2l-7.3 7.3a1.5 1.5 0 0 1-2.1-2.1l6.6-6.6"/>',
  'document':'<path d="M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8Z"/><path d="M14 3.5V8h4.5M8.8 12.5h6.4M8.8 16h4.4"/>',
  'pin':'<path d="M12 20.5s-6-5.6-6-10.5a6 6 0 0 1 12 0c0 4.9-6 10.5-6 10.5Z"/><circle class="ac" cx="12" cy="10" r="2"/>',
  'search':'<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  'external':'<path d="M13.5 4.5h6v6M19.5 4.5 11 13M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  'tag':'<path d="M3.5 12.2V5A1.5 1.5 0 0 1 5 3.5h7.2l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-6.9 6.9a1.5 1.5 0 0 1-2.1 0Z"/><circle class="ac" cx="8" cy="8" r="1.6"/>',
  'bot':'<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 8V5.6M3 12.5v3M21 12.5v3"/><circle class="ac" cx="12" cy="4.2" r="1.4"/><circle class="fc" cx="9.5" cy="13.2" r="1.1"/><circle class="fc" cx="14.5" cy="13.2" r="1.1"/>',
  'play':'<path d="M8 5.5v13l10.5-6.5Z"/>',
  'box':'<path d="M12 3.5 20 7.5v9l-8 4-8-4v-9Z"/><path d="m4 7.5 8 4 8-4M12 11.5v9"/>',
  'print':'<path d="M7 9V4.5h10V9"/><rect x="4" y="9" width="16" height="7.5" rx="1.5"/><path d="M7 14h10v6H7Z"/><circle class="ac" cx="16.8" cy="11.8" r="1"/>',
  'clipboard':'<rect x="5.5" y="5" width="13" height="15.5" rx="1.5"/><path d="M9 5V3.5h6V5M9 11h6M9 14.5h4"/>',
  'mic':'<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>',
  'clock':'<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  'link':'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  'trash':'<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5A1.5 1.5 0 0 0 9 21h6a1.5 1.5 0 0 0 1.5-1.5L17.5 7M10 11v6M14 11v6"/>',
  'flask':'<path d="M9.3 3.5h5.4M10.2 3.5v5.7l-5 8.6a1.8 1.8 0 0 0 1.6 2.7h10.4a1.8 1.8 0 0 0 1.6-2.7l-5-8.6V3.5"/><path d="M7.9 13.8h8.2"/><circle class="ac" cx="12" cy="17" r="1.5"/>',
  'reply':'<path d="M9.5 6 4.5 11l5 5"/><path d="M4.5 11H14a5.5 5.5 0 0 1 5.5 5.5V18"/>',
  'block':'<circle cx="12" cy="12" r="8"/><path d="m6.5 6.5 11 11"/>',
  'download':'<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  'upload':'<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19.5h14"/>',
  'lock':'<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><circle class="ac" cx="12" cy="15.5" r="1.5"/>',
  'bolt':'<path d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12Z"/>',
  'command-centre':'<circle cx="12" cy="12" r="8.2"/><path d="M12 2.6v3M12 18.4v3M2.6 12h3M18.4 12h3"/><circle class="ac" cx="12" cy="12" r="2.6"/>',
  'calendar':'<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/><circle class="ac" cx="15.5" cy="15" r="1.5"/>',
  'camera':'<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.5-2h5L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5Z"/><circle cx="12" cy="12.8" r="3.3"/>',
  'video':'<rect x="3.5" y="6.5" width="12" height="11" rx="2"/><path d="m15.5 10.5 5-3v9l-5-3"/>',
  'image':'<rect x="4" y="5" width="16" height="14" rx="2"/><path d="m4.5 17 5-5 4 4 2.5-2.5 3.5 3.5"/><circle class="ac" cx="15.5" cy="9.5" r="1.6"/>',
  'thumb-up':'<path d="M7.5 10.5v9H5a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z"/><path d="M7.5 10.5 11 4c1.5 0 2.5 1 2.5 2.5v3h4.6a2 2 0 0 1 2 2.3l-1 6.2a2 2 0 0 1-2 1.5H7.5"/>',
  'thumb-down':'<g transform="rotate(180 12 12)"><path d="M7.5 10.5v9H5a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z"/><path d="M7.5 10.5 11 4c1.5 0 2.5 1 2.5 2.5v3h4.6a2 2 0 0 1 2 2.3l-1 6.2a2 2 0 0 1-2 1.5H7.5"/></g>',
  'sparkle':'<path d="M11 4c.6 3.8 2.2 5.4 6 6-3.8.6-5.4 2.2-6 6-.6-3.8-2.2-5.4-6-6 3.8-.6 5.4-2.2 6-6Z"/><circle class="ac" cx="18.3" cy="17.8" r="1.4"/>',
  'send':'<path d="M4 11.5 20 4l-6.5 16-2.5-6.5Z"/><path d="m11 13.5 9-9.5"/>',
  'calculator':'<rect x="5.5" y="3.5" width="13" height="17" rx="2"/><path d="M8.5 7h7"/><circle class="fc" cx="9" cy="12" r="1"/><circle class="fc" cx="12" cy="12" r="1"/><circle class="fc" cx="15" cy="12" r="1"/><circle class="fc" cx="9" cy="16" r="1"/><circle class="fc" cx="12" cy="16" r="1"/><circle class="ac" cx="15" cy="16" r="1.1"/>',
  'orbit':'<circle cx="12" cy="12" r="7.5" stroke-dasharray="3 2.2"/><circle class="ac" cx="12" cy="4.5" r="1.8"/><circle class="fc" cx="17.6" cy="16.6" r="1.3"/>',
  'badge':'<circle class="al" cx="12" cy="12" r="6.5"/>',
  'people':'<circle cx="9" cy="9" r="3"/><path d="M3.5 19c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8M15 6.2a3 3 0 0 1 0 5.6M17 14.5c1.8.5 3 2.1 3.5 4.5"/>',
  'compass':'<circle cx="12" cy="12" r="8"/><path d="m14.8 9.2-1.6 4-4 1.6 1.6-4Z"/>',
  'archive':'<rect x="3.5" y="4.5" width="17" height="4.5" rx="1"/><path d="M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9M10 13h4"/>',
  'fonts':'<path d="M3.5 18.5 8.5 5.5l5 13M5.6 14h5.8"/><circle cx="17.5" cy="15.3" r="2.6"/><path d="M20.1 12v6.5"/>',
  'flag':'<path d="M5.5 20.5V4M5.5 4.5h11l-2 4 2 4h-11"/>',
  'info':'<circle cx="12" cy="12" r="8"/><path d="M12 11v5"/><circle class="fc" cx="12" cy="8" r="1"/>',
  'menu':'<path d="M4.5 7h15M4.5 12h15M4.5 17h15"/>',
  'chev-down':'<path d="m7 10 5 5 5-5"/>',
  'box-done':'<rect class="bxf" x="4" y="4" width="16" height="16" rx="4.5"/><path class="bxk" d="m8.2 12.3 2.6 2.6 5-5.4"/>',
  'box-todo':'<rect x="4.5" y="4.5" width="15" height="15" rx="4"/>',
  'box-skip':'<rect x="4.5" y="4.5" width="15" height="15" rx="4" stroke-dasharray="2.4 2.2"/><path d="M9 12h6"/>',
  'box-wait':'<rect x="4.5" y="4.5" width="15" height="15" rx="4"/><path d="M12 8.5V12l2.2 1.6"/>',
  'box-fail':'<rect class="bxw" x="4" y="4" width="16" height="16" rx="4.5"/><path class="bxk" d="M12 8.2v4.4"/><circle class="bxd" cx="12" cy="15.6" r="1.1"/>'
};
const SB_ICON_PATHS=ICON_PATHS;
function ico(k,cls){const p=ICON_PATHS[k];return p?'<svg class="ci'+(cls?' '+cls:'')+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>':'';}
function sbIco(k){return ico(k);}

// Emoji → icon. Arrows (→ ↑ ↓), dots (● ○), ✦ (Ask) and ⠿ (drag handle) stay as text.
const EMOJI_ICONS={
  '✅':'box-done','⬜':'box-todo','✓':'check','✔':'check','✗':'x','✕':'x','✖':'x','❌':'x',
  '↺':'undo','↻':'refresh','🔄':'refresh','⚠':'warning','✎':'edit','✏':'edit','🖋':'edit','📝':'orders',
  '📎':'attach','📄':'document','📃':'document','🧾':'document','📮':'pin','📍':'pin',
  '🔍':'search','🔎':'search','↗':'external','🏷':'tag','🤖':'bot','▶':'play','📦':'box',
  '⇄':'reconciliation','⟷':'reconciliation','🖨':'print','📋':'clipboard','🎤':'mic','🎙':'mic',
  '⏳':'clock','⌛':'clock','⏱':'clock','🕒':'clock','🔗':'link','🗑':'trash','🧪':'flask','↩':'reply',
  '🚫':'block','⛔':'block','⬇':'download','📥':'received','⬆':'upload','📤':'outgoing',
  '🔐':'lock','🔒':'lock','⚡':'bolt','📅':'calendar','🗓':'calendar','📷':'camera','🎥':'video',
  '🖼':'image','👍':'thumb-up','👎':'thumb-down','✨':'sparkle','📨':'send','➤':'send',
  '🧮':'calculator','🔑':'users','🪐':'orbit','🔴':'badge','👥':'people','🧭':'compass',
  '🗄':'archive','🔤':'fonts','⚑':'flag','🚩':'flag','ⓘ':'info','ℹ':'info','☰':'menu',
  '⚙':'settings','🎨':'customise','✉':'supplier-replies','📧':'supplier-replies','💬':'whatsapp',
  '🚗':'hires-pipeline','🚙':'vehicles','🚘':'vehicles','🚚':'movements','🚛':'movements',
  '🚨':'claims','🎫':'fines','👤':'contacts','🪪':'onboarding','🚦':'licence-checks',
  '📊':'hires-dashboard','📈':'hires-dashboard','📏':'mileage','🛣':'fleet','🏢':'accounts','◉':'accounts'
};
const ICON_SKIP=/^(SCRIPT|STYLE|TEXTAREA|INPUT|SELECT|OPTION|TITLE|svg|CANVAS|CODE|PRE)$/;
const EMOJI_RE=new RegExp('('+Object.keys(EMOJI_ICONS).sort((a,b)=>b.length-a.length).map(k=>k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')\uFE0F?','g');
function iconSkip(el){
  for(let e=el;e&&e.nodeType===1;e=e.parentNode){
    if(ICON_SKIP.test(e.tagName)||e.isContentEditable||(e.classList&&e.classList.contains('no-ico')))return true;
  }
  return false;
}
function iconSwapText(t){
  const v=t.nodeValue;EMOJI_RE.lastIndex=0;if(!EMOJI_RE.test(v))return;
  const p=t.parentNode;if(!p||iconSkip(p))return;
  const frag=document.createDocumentFragment();let last=0;EMOJI_RE.lastIndex=0;let m;
  while((m=EMOJI_RE.exec(v))){
    if(m.index>last)frag.appendChild(document.createTextNode(v.slice(last,m.index)));
    const s=document.createElement('span');s.className='ci-wrap';s.setAttribute('aria-hidden','true');
    s.innerHTML=ico(EMOJI_ICONS[m[1]]);frag.appendChild(s);last=m.index+m[0].length;
  }
  if(last<v.length)frag.appendChild(document.createTextNode(v.slice(last)));
  p.replaceChild(frag,t);
}
function iconSwap(root){
  if(!root)return;
  if(root.nodeType===3){iconSwapText(root);return;}
  if(root.nodeType!==1&&root.nodeType!==11)return;
  if(root.nodeType===1&&iconSkip(root))return;
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>{EMOJI_RE.lastIndex=0;return EMOJI_RE.test(n.nodeValue)?1:3;}});
  const list=[];let n;while((n=w.nextNode()))list.push(n);
  list.forEach(iconSwapText);
}
(function(){
  if(typeof document==='undefined'||window.COVASE_NO_ICON_SWAP)return;
  let queue=[],pending=false;
  const flush=()=>{pending=false;const q=queue;queue=[];q.forEach(n=>{if(n.isConnected)iconSwap(n);});};
  const start=()=>{
    iconSwap(document.body);
    new MutationObserver(ms=>{
      ms.forEach(m=>{if(m.type==='characterData')queue.push(m.target);else m.addedNodes.forEach(n=>queue.push(n));});
      if(queue.length&&!pending){pending=true;queueMicrotask(flush);}
    }).observe(document.body,{childList:true,subtree:true,characterData:true});
  };
  if(document.body)start();else document.addEventListener('DOMContentLoaded',start);
})();
