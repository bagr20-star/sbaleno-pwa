(() => {
  'use strict';
  const STORE = 'sbaleno-pwa-data-v1';
  const groups = {
    'Doklady a peníze': ['Občanský průkaz nebo pas', 'Platební karta a hotovost', 'Cestovní pojištění', 'Letenky a potvrzení rezervací'],
    'Oblečení': ['Spodní prádlo', 'Ponožky', 'Trička', 'Kalhoty nebo šortky', 'Mikina nebo svetr', 'Oblečení na spaní', 'Plavky'],
    'Hygiena': ['Zubní kartáček a pasta', 'Šampon a sprchový gel', 'Deodorant', 'Opalovací krém'],
    'Elektronika': ['Mobilní telefon', 'Nabíječka', 'Sluchátka'],
    'Na cestu': ['Láhev na vodu', 'Sluneční brýle', 'Léky', 'Klíče od domu']
  };
  const glyph = { 'Letadlo': '✈', 'Auto': '⌁', 'Vlak': '▰', 'Autobus': '▰' };
  let state = readState();
  let currentView = 'home';
  let pendingStay = null;
  let toastTimer;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const main = $('#main');
  const tripDialog = $('#tripDialog');
  const stayDialog = $('#stayDialog');
  const confirmDialog = $('#confirmDialog');

  function readState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE));
      if (saved && Array.isArray(saved.trips) && Array.isArray(saved.reservations)) return saved;
    } catch (_) { /* Start with an empty local plan. */ }
    return { trips: [], reservations: [] };
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); }
    catch (_) { showToast('Úložiště je plné. Uvolněte místo v prohlížeči.'); }
  }
  function esc(value = '') {
    return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }
  function parseDate(value) {
    if (!value) return null;
    const iso = value.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
    if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3]);
    const cz = value.match(/\b(\d{1,2})\.?\s*(\d{1,2})\.?\s*(20\d{2})\b/);
    if (cz) return new Date(+cz[3], +cz[2] - 1, +cz[1]);
    const months = { january:0,february:1,march:2,april:3,may:4,june:5,july:6,august:7,september:8,october:9,november:10,december:11,leden:0,únor:1,unor:1,březen:2,brezen:2,duben:3,květen:4,kveten:4,červen:5,cerven:5,červenec:6,cervenec:6,srpen:7,září:8,zari:8,říjen:9,rijen:9,listopad:10,prosinec:11 };
    const named = value.toLocaleLowerCase('cs').match(/\b(\d{1,2})\.?\s*([a-zá-ž]+)\.?\s*(20\d{2})\b|\b([a-zá-ž]+)\s+(\d{1,2}),?\s*(20\d{2})\b/i);
    if (named) {
      const day = +(named[1] || named[5]);
      const monthName = named[2] || named[4];
      const year = +(named[3] || named[6]);
      const month = months[monthName];
      if (month !== undefined) return new Date(year, month, day);
    }
    return null;
  }
  function dateISO(date) {
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  }
  function formatDate(value, options = { day: 'numeric', month: 'long' }) {
    const date = new Date(`${value}T12:00:00`);
    return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('cs-CZ', options).format(date);
  }
  function dateRange(start, end) {
    return `${formatDate(start)} – ${formatDate(end, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  }
  function dayCount(start, end) {
    return Math.max(1, Math.round((new Date(`${end}T12:00:00`) - new Date(`${start}T12:00:00`)) / 86400000) + 1);
  }
  function remaining(trip) {
    const n = Math.ceil((new Date(`${trip.start}T12:00:00`) - new Date().setHours(12, 0, 0, 0)) / 86400000);
    if (n < 0) return 'Probíhající cesta';
    if (n === 0) return 'Odjíždíte dnes';
    if (n === 1) return 'Odjíždíte zítra';
    return `Odjezd za ${n} dní`;
  }
  function progress(trip) {
    const items = trip.items || [];
    return items.length ? Math.round(items.filter(item => item.done).length / items.length * 100) : 0;
  }
  function activeTrip() {
    const today = dateISO(new Date());
    return state.trips.filter(trip => trip.end >= today).sort((a, b) => a.start.localeCompare(b.start))[0] || null;
  }
  function welcome() {
    const hour = new Date().getHours();
    const greeting = hour < 11 ? 'Dobré ráno' : hour < 18 ? 'Hezký den' : 'Dobrý večer';
    return `${greeting}, cestovateli`;
  }
  function hero() {
    return `<section class="hero"><div class="hero-copy"><span class="eyebrow">VÁŠ DALŠÍ PŘÍBĚH ČEKÁ</span><h2>Lehčí kufr. Klidnější cesta.</h2><p>Naplánujte cestu a my vám pomůžeme pohlídat, na co před odjezdem nezapomenout.</p><button class="button" data-action="new-trip">Naplánovat cestu <span>→</span></button></div><div class="hero-art" aria-hidden="true"><div class="sun"></div><span class="plane">✈</span><span class="hero-spark a">✳</span><span class="hero-spark b">✦</span><div class="hill one"></div><div class="hill two"></div></div></section>`;
  }
  function navTo(view) {
    currentView = view;
    $$('.nav-item, .mobile-nav button').forEach(button => button.classList.toggle('active', button.dataset.view === view));
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function render() {
    $('#tripCount').textContent = state.trips.length;
    $('#inboxCount').textContent = state.reservations.length;
    if (currentView === 'home') renderHome();
    else if (currentView === 'trips') renderTrips();
    else if (currentView === 'inbox') renderInbox();
    else renderDetail(currentView.slice(5));
  }
  function renderHome() {
    const trip = activeTrip();
    const reservations = state.reservations;
    main.innerHTML = `
      <div class="welcome-row"><div><span class="eyebrow">${new Intl.DateTimeFormat('cs-CZ', { weekday: 'long' }).format(new Date()).toLocaleUpperCase('cs-CZ')} · VÁŠ CESTOVNÍ ASISTENT</span><h1>${welcome()}</h1><p>Vše, co potřebujete na cestu, hezky pohromadě.</p></div><button class="button primary" data-action="new-trip"><span>＋</span> Nová cesta</button></div>
      ${trip ? '' : hero()}
      <div class="section-heading"><h2>${trip ? 'Vaše nejbližší cesta' : 'Začněte plánovat'}</h2>${trip ? `<button class="text-link" data-view="trips">Všechny cesty →</button>` : ''}</div>
      <div class="dashboard-grid">
        <section>${trip ? tripCard(trip) : `<div class="empty-state"><div class="empty-icon">✧</div><h2>Zatím nemáte naplánovanou cestu</h2><p>Vytvořte si první cestu a připravte si balicí seznam na míru.</p><button class="button primary" data-action="new-trip">Vytvořit první cestu <span>→</span></button></div>`}
          ${reservations.length ? `<div class="reservation-banner"><span class="mini-icon">✉</span><div><strong>Máte nový pobyt ke kontrole</strong><p>${esc(reservations[0].hotel || reservations[0].city)} · ${dateRange(reservations[0].start, reservations[0].end)}</p></div><button class="text-link" data-view="inbox">Zobrazit →</button></div>` : ''}
        </section>
        <div class="side-stack">
          <article class="mini-card"><div class="mini-card-head"><span class="mini-icon">✦</span></div><h3>Rezervace ubytování</h3><p>Vložte text potvrzení. Sbaleno najde hotel a termín pobytu.</p><button class="text-link" data-action="new-stay">Přidat rezervaci →</button></article>
          <article class="mini-card"><div class="mini-card-head"><span class="mini-icon lav">◷</span></div><h3>Vaše data zůstávají u vás</h3><p>Cesty a seznamy se ukládají jen v tomto prohlížeči. Aplikace funguje i bez připojení.</p></article>
        </div>
      </div>
      ${trip ? `<div class="section-heading"><h2>Co ještě přibalit?</h2><button class="text-link" data-action="open-trip" data-id="${trip.id}">Otevřít seznam →</button></div><div class="trip-card"><div class="trip-kicker"><span class="dot"></span> BALICÍ SEZNAM</div><div class="checklist-preview">${(trip.items || []).filter(item => !item.done).slice(0, 4).map(item => `<div class="check-row"><input type="checkbox" data-item="${item.id}" aria-label="Označit ${esc(item.name)} jako sbaleno"><label>${esc(item.name)}</label></div>`).join('') || '<p class="muted">Všechno máte sbaleno. Výborně!</p>'}</div></div>` : ''}`;
  }
  function tripCard(trip) {
    const pct = progress(trip);
    return `<article class="trip-card"><div class="trip-card-top"><div><div class="trip-kicker"><span class="dot"></span>${remaining(trip)}</div><h3>${esc(trip.name)}</h3><div class="trip-destination">${esc(trip.destination)} · ${esc(trip.type)}</div></div><span class="trip-symbol">${glyph[trip.transport] || '✦'}</span></div><div class="trip-dates">▦ ${dateRange(trip.start, trip.end)} <span>·</span> ${dayCount(trip.start, trip.end)} dní</div><div class="trip-progress"><div class="progress-meta"><span>Balicí seznam</span><span>${pct} % hotovo</span></div><div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div></div><div class="trip-footer"><div class="face-pile"><span class="face">J</span><span class="face">${trip.people || 1}</span></div><button class="button" data-action="open-trip" data-id="${trip.id}">Otevřít cestu <span>→</span></button></div></article>`;
  }
  function renderTrips() {
    const trips = [...state.trips].sort((a, b) => a.start.localeCompare(b.start));
    main.innerHTML = `<div class="page-head"><div><span class="eyebrow">VAŠE PLÁNY A ZÁŽITKY</span><h1>Moje cesty</h1><p>${trips.length ? `Máte naplánováno ${trips.length} ${trips.length === 1 ? 'cestu' : 'cest'}.` : 'Vaše cesty a jejich balicí seznamy.'}</p></div><button class="button primary" data-action="new-trip">＋ Nová cesta</button></div>${trips.length ? `<div class="trip-list">${trips.map(trip => `<article class="simple-trip"><span class="trip-symbol">${glyph[trip.transport] || '✦'}</span><div><h3>${esc(trip.name)}</h3><p>${esc(trip.destination)} · ${dateRange(trip.start, trip.end)} · ${progress(trip)} % sbaleno</p></div><button class="button" data-action="open-trip" data-id="${trip.id}">Otevřít →</button></article>`).join('')}</div>` : `<div class="empty-state"><div class="empty-icon">⌁</div><h2>Vaše další cesta začíná tady</h2><p>Přidejte termín a destinaci. Balicí seznam připravíme za vás.</p><button class="button primary" data-action="new-trip">Naplánovat cestu <span>→</span></button></div>`}`;
  }
  function renderInbox() {
    main.innerHTML = `<div class="page-head"><div><span class="eyebrow">POTVRZENÍ Z E-MAILU</span><h1>Rezervace</h1><p>Zkontrolujte rozpoznaný pobyt a vytvořte si cestu.</p></div><button class="button primary" data-action="new-stay">＋ Vložit potvrzení</button></div>${state.reservations.length ? state.reservations.map(stay => `<article class="reservation-card"><span class="mini-icon">⌂</span><div><h3>${esc(stay.hotel || stay.city || 'Ubytování')}</h3><p>${[stay.city, stay.address].filter(Boolean).map(esc).join(' · ')} · ${dateRange(stay.start, stay.end)}</p></div><button class="button" data-action="confirm-stay" data-id="${stay.id}">Zkontrolovat →</button><button class="text-link" aria-label="Skrýt rezervaci" data-action="dismiss-stay" data-id="${stay.id}">Skrýt</button></article>`).join('') : `<div class="empty-state"><div class="empty-icon">✉</div><h2>Čekáme na první potvrzení</h2><p>Vložte text e-mailu s rezervací a my připravíme návrh cesty.</p><button class="button primary" data-action="new-stay">Vložit potvrzení <span>→</span></button></div>`}<div class="reservation-info"><strong>Gmail a Apple Mail</strong><br>Tato webová verze zatím neumí číst schránku přímo. Otevřete potvrzení, zkopírujte jeho text a vložte ho sem. Rozpoznané údaje zůstanou v tomto zařízení.</div>`;
  }
  function renderDetail(id) {
    const trip = state.trips.find(item => item.id === id);
    if (!trip) { navTo('trips'); return; }
    const items = trip.items || [];
    const categories = [...new Set(items.map(item => item.category || 'Na cestu'))];
    main.innerHTML = `<div class="detail-top"><button class="back-button" data-view="trips" aria-label="Zpět na cesty">←</button><span class="eyebrow">VAŠE CESTA</span></div><section class="detail-hero"><span class="eyebrow">${remaining(trip).toUpperCase()}</span><h1>${esc(trip.name)}</h1><p>${esc(trip.destination)} · ${dateRange(trip.start, trip.end)}</p><div class="detail-stats"><div class="detail-stat"><strong>${dayCount(trip.start, trip.end)} dní</strong><small>Délka cesty</small></div><div class="detail-stat"><strong>${trip.people || 1}</strong><small>Cestující</small></div><div class="detail-stat"><strong>${progress(trip)} %</strong><small>Sbaleno</small></div></div></section><section class="checklist"><div class="checklist-head"><h2>Balicí seznam</h2><span>${items.filter(item => item.done).length} z ${items.length} hotovo</span></div>${categories.map(category => `<div class="category-label">${esc(category)}</div>${items.filter(item => item.category === category).map(item => `<div class="check-row ${item.done ? 'done' : ''}"><input type="checkbox" data-item="${item.id}" ${item.done ? 'checked' : ''} aria-label="${item.done ? 'Odebrat sbalení' : 'Označit jako sbaleno'}"><label>${esc(item.name)}</label><button class="more-button" data-action="delete-item" data-id="${item.id}" aria-label="Odebrat položku">×</button></div>`).join('')}`).join('')}<form class="add-item-row" id="addItemForm"><input name="item" placeholder="Přidat vlastní položku…" aria-label="Nová položka seznamu" required><button class="button" type="submit">＋ Přidat</button></form></section>`;
  }
  function starterItems(days, type) {
    const list = [];
    for (const [category, names] of Object.entries(groups)) for (const name of names) list.push({ id: newId(), name, category, done: false });
    if (days >= 7) list.push({ id: newId(), name: 'Dostatek oblečení na převlečení', category: 'Oblečení', done: false });
    if (type === 'Turistika') list.push({ id: newId(), name: 'Pevná turistická obuv', category: 'Sport', done: false }, { id: newId(), name: 'Pláštěnka', category: 'Sport', done: false });
    if (type === 'Lyžování') list.push({ id: newId(), name: 'Lyžařské oblečení', category: 'Sport', done: false }, { id: newId(), name: 'Rukavice a brýle', category: 'Sport', done: false });
    if (type === 'Pobyt u moře') list.push({ id: newId(), name: 'Plážová osuška', category: 'Oblečení', done: false }, { id: newId(), name: 'Plážová taška', category: 'Oblečení', done: false });
    return list;
  }
  function newId() { return (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`); }
  function showToast(message) {
    const toast = $('#toast'); toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
  }
  function openTripForm() {
    const form = $('#tripForm');
    const start = new Date(); start.setDate(start.getDate() + 14);
    const end = new Date(start); end.setDate(end.getDate() + 6);
    form.elements.start.value = dateISO(start); form.elements.end.value = dateISO(end);
    tripDialog.showModal();
  }
  function createTrip(form) {
    const values = new FormData(form);
    const start = values.get('start'), end = values.get('end');
    if (!start || !end || end < start) { showToast('Datum návratu musí být stejné nebo pozdější než odjezd.'); return; }
    const destination = String(values.get('destination')).trim();
    const type = String(values.get('type'));
    const trip = { id: newId(), name: String(values.get('name')).trim() || `Cesta do ${destination}`, destination, type, start, end, transport: String(values.get('transport')), people: Number(values.get('people')) || 1, items: starterItems(dayCount(start, end), type), created: Date.now() };
    state.trips.push(trip); save(); tripDialog.close(); render(); showToast('Cesta je připravená. Přidejte ji do svého balicího plánu.');
  }
  function findField(text, labels) {
    for (const label of labels) {
      const match = text.match(new RegExp(`(?:^|\\n)\\s*(?:${label})\\s*[:–-]?\\s*([^\\n]{1,160})`, 'im'));
      if (match) return match[1].trim();
    }
    return '';
  }
  function parseStay(text) {
    if (/\b(cancelled|canceled|cancellation confirmation|zrušen[ao]|storno rezervace|potvrzení zrušení)\b/i.test(text)) return null;
    const inLabel = '(?:check[ -]?in(?: date)?|příjezd|datum příjezdu|arrival(?: date)?)';
    const outLabel = '(?:check[ -]?out(?: date)?|odjezd|datum odjezdu|departure(?: date)?)';
    if ((text.match(new RegExp(`(?:^|\\n)\\s*${inLabel}\\b`, 'gim')) || []).length !== 1 || (text.match(new RegExp(`(?:^|\\n)\\s*${outLabel}\\b`, 'gim')) || []).length !== 1) return null;
    const startText = findField(text, [inLabel]);
    const endText = findField(text, [outLabel]);
    const startDate = parseDate(startText), endDate = parseDate(endText);
    if (!startDate || !endDate || endDate <= startDate) return null;
    const hotel = findField(text, ['název hotelu','hotel name','hotel(?! address| confirmation| reservation)','ubytování','property name','accommodation']);
    const city = findField(text, ['město','city','destinace','destination']);
    const address = findField(text, ['adresa hotelu','adresa','hotel address','address']);
    if (!hotel && !city && !address) return null;
    const stay = { id: newId(), hotel, city, address, start: dateISO(startDate), end: dateISO(endDate) };
    const signature = `${hotel.toLocaleLowerCase()}|${city.toLocaleLowerCase()}|${stay.start}|${stay.end}`;
    if (state.reservations.some(item => item.signature === signature)) return { duplicate: true };
    stay.signature = signature;
    return stay;
  }
  function confirmStay(id) {
    pendingStay = state.reservations.find(item => item.id === id) || null;
    if (!pendingStay) return;
    $('#confirmSummary').innerHTML = `<div class="confirm-summary"><strong>${esc(pendingStay.hotel || pendingStay.city || 'Ubytování')}</strong><span>${[pendingStay.city, pendingStay.address].filter(Boolean).map(esc).join(' · ')}</span><span>${dateRange(pendingStay.start, pendingStay.end)}</span></div>`;
    confirmDialog.showModal();
  }
  function makeTripFromStay(stay) {
    const destination = stay.city || stay.address || stay.hotel;
    const trip = { id: newId(), name: stay.hotel || `Cesta do ${destination}`, destination, type: 'Dovolená', start: stay.start, end: stay.end, transport: 'Auto', people: 1, items: starterItems(dayCount(stay.start, stay.end), 'Dovolená'), created: Date.now(), hotel: stay.hotel, address: stay.address };
    state.trips.push(trip);
    state.reservations = state.reservations.filter(item => item.id !== stay.id);
    save(); confirmDialog.close(); navTo(`trip-${trip.id}`); showToast('Cesta vytvořena. Balicí seznam je připravený.');
  }
  document.addEventListener('click', event => {
    const viewButton = event.target.closest('[data-view]');
    if (viewButton) { event.preventDefault(); navTo(viewButton.dataset.view); return; }
    const action = event.target.closest('[data-action]');
    if (!action) return;
    switch (action.dataset.action) {
      case 'new-trip': openTripForm(); break;
      case 'new-stay': $('#stayForm').reset(); stayDialog.showModal(); break;
      case 'open-trip': navTo(`trip-${action.dataset.id}`); break;
      case 'confirm-stay': confirmStay(action.dataset.id); break;
      case 'dismiss-stay': state.reservations = state.reservations.filter(item => item.id !== action.dataset.id); save(); render(); showToast('Návrh rezervace byl skryt.'); break;
      case 'delete-item': { const trip = state.trips.find(item => `trip-${item.id}` === currentView); if (trip) { trip.items = trip.items.filter(item => item.id !== action.dataset.id); save(); render(); } break; }
    }
  });
  document.addEventListener('change', event => {
    if (event.target.matches('[data-item]')) {
      const trip = state.trips.find(item => item.id === currentView.slice(5)) || activeTrip();
      const item = trip?.items.find(entry => entry.id === event.target.dataset.item);
      if (item) { item.done = event.target.checked; save(); render(); }
    }
  });
  document.addEventListener('submit', event => {
    if (event.target.id === 'tripForm') { event.preventDefault(); createTrip(event.target); }
    if (event.target.id === 'stayForm') {
      event.preventDefault();
      const parsed = parseStay(new FormData(event.target).get('message').trim());
      if (!parsed) { showToast('Nenašli jsme platný pobyt. Zkontrolujte hotel a oba termíny včetně roku.'); return; }
      if (parsed.duplicate) { showToast('Tento pobyt už máte v návrzích.'); return; }
      state.reservations.unshift(parsed); save(); stayDialog.close(); navTo('inbox'); showToast('Pobyt připravený ke kontrole.');
    }
    if (event.target.id === 'confirmForm') { event.preventDefault(); if (pendingStay) makeTripFromStay(pendingStay); }
    if (event.target.id === 'addItemForm') {
      event.preventDefault(); const trip = state.trips.find(item => item.id === currentView.slice(5)); const name = new FormData(event.target).get('item').trim();
      if (trip && name) { trip.items.push({ id: newId(), name, category: 'Moje položky', done: false }); save(); render(); showToast('Položka přidaná do seznamu.'); }
    }
  });
  $$('.close-dialog').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
  let installPrompt;
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPrompt = event; $('#installBtn').hidden = false; });
  $('#installBtn').addEventListener('click', async () => {
    if (!installPrompt) { showToast('V Safari klepněte na Sdílet a potom Přidat na plochu.'); return; }
    installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null;
  });
  const updateConnection = () => $('#connection').innerHTML = `<i></i> ${navigator.onLine ? 'Offline připraveno' : 'Pracujete offline'}`;
  window.addEventListener('online', updateConnection); window.addEventListener('offline', updateConnection); updateConnection();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
  render();
})();
