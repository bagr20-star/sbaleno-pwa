(() => {
  'use strict';
  const STORE = 'sbaleno-pwa-data-v1';
  const glyph = { 'Letadlo': '✈', 'Auto': '⌁', 'Vlak': '▰', 'Autobus': '▰' };
  let state = readState();
  let currentView = 'home';
  let pendingStay = null;
  let editingTrip = null;
  let formStay = null;
  let toastTimer;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const main = $('#main');
  const tripDialog = $('#tripDialog');
  const stayDialog = $('#stayDialog');
  const confirmDialog = $('#confirmDialog');

  const shareDialog = $('#shareDialog');
  const joinDialog = $('#joinDialog');
  const shareWrites = new Set();
  const shareReads = new Set();
  let sharingTrip;
  let incomingInvite;

  function readState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE));
      if (saved && Array.isArray(saved.trips) && Array.isArray(saved.reservations)) return saved;
    } catch (_) { /* Start with an empty local plan. */ }
    return { trips: [], reservations: [], dismissedBookings: [] };
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); }
    catch (_) { showToast('Úložiště je plné. Uvolněte místo v prohlížeči.'); }
  }
  function esc(value = '') {
    return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }
  function calendarDate(year, month, day) {
    const date = new Date(year, month, day);
    return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day
      ? date : null;
  }

  function parseDate(value) {
    if (!value) return null;
    const iso = value.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
    if (iso) return calendarDate(+iso[1], +iso[2] - 1, +iso[3]);
    const cz = value.match(/\b(\d{1,2})\.\s*(\d{1,2})\.\s*(20\d{2})\b/);
    if (cz) return calendarDate(+cz[3], +cz[2] - 1, +cz[1]);
    const months = { january:0,february:1,march:2,april:3,may:4,june:5,july:6,august:7,september:8,october:9,november:10,december:11,leden:0,únor:1,unor:1,březen:2,brezen:2,duben:3,květen:4,kveten:4,červen:5,cerven:5,červenec:6,cervenec:6,srpen:7,září:8,zari:8,říjen:9,rijen:9,listopad:10,prosinec:11,ledna:0,února:1,března:2,dubna:3,května:4,června:5,července:6,srpna:7,října:9,listopadu:10,prosince:11 };
    const named = value.toLocaleLowerCase('cs').match(/\b(\d{1,2})\.?\s*([a-zá-ž]+)\.?\s*(20\d{2})\b|\b([a-zá-ž]+)\s+(\d{1,2}),?\s*(20\d{2})\b/i);
    if (named) {
      const day = +(named[1] || named[5]);
      const monthName = named[2] || named[4];
      const year = +(named[3] || named[6]);
      const month = months[monthName];
      if (month !== undefined) return calendarDate(year, month, day);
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
    const n = Math.round((new Date(`${trip.start}T12:00:00`) - new Date().setHours(12, 0, 0, 0)) / 86400000);
    const today = dateISO(new Date());
    if (trip.end < today) return 'Dokončená cesta';
    if (n < 0 && trip.end === today) return 'Dnes se vracíte';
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
    return state.trips.filter(trip => !trip.sharedOnly && trip.end >= today).sort((a, b) => (a.start || '').localeCompare(b.start || ''))[0] || null;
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
    void refreshSharedList();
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
          <article class="mini-card"><div class="mini-card-head"><span class="mini-icon lav">◷</span></div><h3>Vaše data zůstávají u vás</h3><p>Vlastní cesty fungují offline. Společný seznam se aktualizuje přes internet.</p></article>
        </div>
      </div>
      ${trip ? `<div class="section-heading"><h2>Co ještě přibalit?</h2><button class="text-link" data-action="open-trip" data-id="${trip.id}">Otevřít seznam →</button></div><div class="trip-card"><div class="trip-kicker"><span class="dot"></span> BALICÍ SEZNAM</div><div class="checklist-preview">${(trip.items || []).filter(item => !item.done).slice(0, 4).map(item => `<div class="check-row"><input type="checkbox" id="item-${item.id}" data-item="${item.id}" aria-label="Označit ${esc(item.name)} jako sbaleno"><label for="item-${item.id}">${esc(item.name)}${item.quantity > 1 ? ` · ${item.quantity}×` : ""}${item.action && !item.done ? ` · ${esc(item.action)}` : ""}</label></div>`).join('') || '<p class="muted">Všechno máte sbaleno. Výborně!</p>'}</div></div>` : ''}`;
  }
  function tripCard(trip) {
    const pct = progress(trip);
    return `<article class="trip-card"><div class="trip-card-top"><div><div class="trip-kicker"><span class="dot"></span>${remaining(trip)}</div><h3>${esc(trip.name)}</h3><div class="trip-destination">${esc(trip.destination)} · ${esc(trip.type)}</div></div><span class="trip-symbol">${glyph[trip.transport] || '✦'}</span></div><div class="trip-dates">▦ ${dateRange(trip.start, trip.end)} <span>·</span> ${dayCount(trip.start, trip.end)} dní</div><div class="trip-progress"><div class="progress-meta"><span>Balicí seznam</span><span>${pct} % hotovo</span></div><div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div></div><div class="trip-footer"><div class="face-pile"><span class="face">J</span><span class="face">${trip.people || 1}</span></div><button class="button" data-action="open-trip" data-id="${trip.id}">Otevřít cestu <span>→</span></button></div></article>`;
  }
  function renderTrips() {
    const trips = [...state.trips].sort((a, b) => (a.start || '').localeCompare(b.start || ''));
    main.innerHTML = `<div class="page-head"><div><span class="eyebrow">VAŠE PLÁNY A ZÁŽITKY</span><h1>Moje cesty</h1><p>${trips.length ? `Máte naplánováno ${trips.length} ${trips.length === 1 ? 'cestu' : 'cest'}.` : 'Vaše cesty a jejich balicí seznamy.'}</p></div><button class="button primary" data-action="new-trip">＋ Nová cesta</button></div>${trips.length ? `<div class="trip-list">${trips.map(trip => `<article class="simple-trip"><span class="trip-symbol">${glyph[trip.transport] || '✦'}</span><div><h3>${esc(trip.name)}</h3><p>${trip.sharedOnly ? "Společný seznam" : esc(trip.destination) + " · " + dateRange(trip.start, trip.end)} · ${progress(trip)} % sbaleno</p></div><button class="button" data-action="open-trip" data-id="${trip.id}">Otevřít →</button></article>`).join('')}</div>` : `<div class="empty-state"><div class="empty-icon">⌁</div><h2>Vaše další cesta začíná tady</h2><p>Přidejte termín a destinaci. Balicí seznam připravíme za vás.</p><button class="button primary" data-action="new-trip">Naplánovat cestu <span>→</span></button></div>`}`;
  }
  function renderInbox() {
    main.innerHTML = `<div class="page-head"><div><span class="eyebrow">POTVRZENÍ Z E-MAILU</span><h1>Rezervace</h1><p>Zkontrolujte rozpoznaný pobyt a vytvořte si cestu.</p></div><button class="button primary" data-action="new-stay">＋ Vložit potvrzení</button></div>${state.reservations.length ? state.reservations.map(stay => `<article class="reservation-card"><span class="mini-icon">⌂</span><div><h3>${esc(stay.hotel || stay.city || 'Ubytování')}</h3><p>${[stay.city, stay.address].filter(Boolean).map(esc).join(' · ')} · ${dateRange(stay.start, stay.end)}</p></div><button class="button" data-action="confirm-stay" data-id="${stay.id}">Zkontrolovat →</button><button class="text-link" aria-label="Skrýt rezervaci" data-action="dismiss-stay" data-id="${stay.id}">Skrýt</button></article>`).join('') : `<div class="empty-state"><div class="empty-icon">✉</div><h2>Čekáme na první potvrzení</h2><p>Vložte text e-mailu s rezervací a my připravíme návrh cesty.</p><button class="button primary" data-action="new-stay">Vložit potvrzení <span>→</span></button></div>`}<div class="reservation-info"><strong>Gmail a Apple Mail</strong><br>Tato webová verze zatím neumí číst schránku přímo. Otevřete potvrzení, zkopírujte jeho text a vložte ho sem. Rozpoznané údaje zůstanou v tomto zařízení.</div>`;
  }
  function renderDetail(id) {
    const trip = state.trips.find(item => item.id === id);
    if (!trip) { navTo('trips'); return; }
    const items = trip.items || [];
    const categories = [...new Set(items.map(item => item.category || 'Na cestu'))];
    const actions = trip.sharedOnly ? '' : `
      <button class="button" data-action="edit-trip" data-id="${trip.id}">Upravit cestu</button>
      <button class="button" data-action="share-trip" data-id="${trip.id}">Sdílet seznam</button>`;
    const tripDetails = trip.sharedOnly ? '' : `
      <p>${esc(trip.destination)} · ${dateRange(trip.start, trip.end)}</p>
      ${trip.hotel || trip.address ? `<p>${[trip.hotel, trip.address].filter(Boolean).map(esc).join(' · ')}</p>` : ''}
      <div class="detail-stats">
        <div class="detail-stat"><strong>${dayCount(trip.start, trip.end)} dní</strong><small>Délka cesty</small></div>
        <div class="detail-stat"><strong>${trip.people || 1}</strong><small>Cestující</small></div>
        <div class="detail-stat"><strong>${progress(trip)} %</strong><small>Sbaleno</small></div>
      </div>`;
    const syncStatus = navigator.onLine ? 'Společný seznam · synchronizuje se' : 'Poslední uložená verze · offline';
    main.innerHTML = `
      <div class="detail-top"><button class="back-button" data-view="trips" aria-label="Zpět na cesty">←</button>${actions}</div>
      <section class="detail-hero">
        <span class="eyebrow">${trip.sharedOnly ? 'SDÍLENÝ SEZNAM' : remaining(trip).toUpperCase()}</span>
        <h1>${esc(trip.name)}</h1>${tripDetails}
        ${trip.sharing && !trip.sharing.pending ? `<p id="sharedStatus" role="status">${syncStatus}</p>` : ''}
      </section>
      <section class="checklist"><div class="checklist-head"><h2>Balicí seznam</h2><span>${items.filter(item => item.done).length} z ${items.length} hotovo</span></div>${categories.map(category => `<div class="category-label">${esc(category)}</div>${items.filter(item => item.category === category).map(item => `<div class="check-row ${item.done ? 'done' : ''}"><input type="checkbox" id="item-${item.id}" data-item="${item.id}" ${item.done ? 'checked' : ''} aria-label="${item.done ? 'Odebrat sbalení' : 'Označit jako sbaleno'}"><label for="item-${item.id}">${esc(item.name)}${item.quantity > 1 ? ` · ${item.quantity}×` : ""}${item.action && !item.done ? ` · ${esc(item.action)}` : ""}</label><button class="more-button" data-action="delete-item" data-id="${item.id}" aria-label="Odebrat položku">×</button></div>`).join('')}`).join('')}<form class="add-item-row" id="addItemForm"><input name="item" maxlength="200" placeholder="Přidat vlastní položku…" aria-label="Nová položka seznamu" required><button class="button" type="submit">＋ Přidat</button></form></section>`;
  }
  // Rules follow the packing generator in Sbaleno for iPhone 4.1.1.
  function starterItems(days, { type, transport, baggage, adults, children }) {
    function item(name, category, quantity = 1, action = '') {
      return { id: newId(), name, category, quantity, action, done: false };
    }

    function transportItems() {
      switch (transport) {
        case "Letadlo":
          return [
            item("Letenky / boarding pass", "Doklady a peníze", 1),
            item("Online check-in", "Úkoly před odjezdem", 1),
            item("Sluchátka", "Na cestu", 1),
            item("Prázdná láhev na vodu", "Na cestu", 1),
            item("Tekutiny do uzavíratelného sáčku", "Na cestu", 1),
            ...(baggage === "Odbavený kufr" ? [item("Označení odbaveného kufru", "Na cestu")] : [])
          ];
        case "Auto":
          return [
            item("Řidičský průkaz", "Doklady a peníze", 1),
            item("Doklady a pojištění vozidla", "Doklady a peníze", 1),
            item("Nabíjecí kabel do auta", "Elektronika", 1),
            item("Dálniční známky a mýtné", "Úkoly před odjezdem", 1),
            item("Zkontrolovat tlak v pneumatikách", "Úkoly před odjezdem", 1)
          ];
        case "Vlak":
        case "Autobus":
          return [
            item("Jízdenky", "Doklady a peníze", 1),
            item("Sluchátka", "Na cestu", 1),
            item("Pití a svačina", "Na cestu", 1)
          ];
        default:
          return [];
      }
    }

    function tripTypeItems() {
      switch (type) {
        case "Služební cesta":
          return [
            item("Notebook", "Práce", 1),
            item("Nabíječka notebooku", "Práce", 1, 'Nabít'),
            item("USB-C / HDMI adaptér", "Práce", 1),
            item("Prezentace uložená offline", "Práce", 1),
            item("Záložní kopie prezentace", "Práce", 1),
            item("Pracovní telefon", "Práce", 1),
            item("Společenská košile", "Oblečení", Math.max(1, Math.min(days, 4))),
            item("Společenské boty", "Obuv", 1),
            item("Potvrzení registrace / pozvánka", "Doklady a peníze", 1)
          ];
        case "Pobyt u moře":
          return [
            item("Plavky", "Oblečení", 2),
            item("Opalovací krém", "Léky a zdraví", 1),
            item("Pokrývka hlavy", "Oblečení", 1),
            item("Plážová obuv", "Obuv", 1),
            item("Plážová taška", "Na cestu", 1),
            item("Vybavení na šnorchlování", "Sport a aktivity", 1)
          ];
        case "Lyžování":
          return [
            item("Lyžařská bunda a kalhoty", "Sport a aktivity", 1),
            item("Funkční prádlo", "Oblečení", Math.max(2, Math.ceil(days / 2))),
            item("Lyžařské ponožky", "Oblečení", Math.max(2, days)),
            item("Helma", "Sport a aktivity", 1),
            item("Lyžařské brýle", "Sport a aktivity", 1),
            item("Rukavice", "Sport a aktivity", 2),
            item("Skipasy / potvrzení rezervace", "Doklady a peníze", 1),
            item("Krém proti slunci a mrazu", "Léky a zdraví", 1)
          ];
        case "Turistika":
          return [
            item("Turistické boty", "Obuv", 1),
            item("Nepromokavá bunda", "Oblečení", 1),
            item("Batoh", "Sport a aktivity", 1),
            item("Láhev na vodu", "Sport a aktivity", 1),
            item("Čelovka", "Elektronika", 1, 'Nabít'),
            item("Offline turistické mapy", "Úkoly před odjezdem", 1)
          ];
        case "Wellness":
          return [
            item("Plavky", "Oblečení", 1),
            item("Župan", "Oblečení", 1),
            item("Pantofle", "Obuv", 1),
            item("Oblečení na večeři", "Oblečení", 1)
          ];
        case "Poznávací víkend":
          return [
            item("Malý denní batoh", "Na cestu", 1),
            item("Pohodlné boty na celý den", "Obuv", 1),
            item("Rezervace vstupenek", "Doklady a peníze", 1),
            item("Offline mapa města", "Úkoly před odjezdem", 1)
          ];
        case "Dovolená":
          return [
            item("Fotoaparát / GoPro", "Elektronika", 1, 'Nabít'),
            item("Nabíječka fotoaparátu", "Elektronika", 1),
            item("Kniha nebo čtečka", "Na cestu", 1)
          ];
        default:
          return [];
      }
    }

    const items = [
      item("Občanský průkaz / pas", "Doklady a peníze", adults + children),
      item("Platební karta a hotovost", "Doklady a peníze", 1),
      item("Kartičky zdravotní pojišťovny", "Doklady a peníze", adults + children),
      item("Cestovní pojištění", "Doklady a peníze", 1),
      item("Spodní prádlo", "Oblečení", days + 1),
      item("Ponožky", "Oblečení", days + 1),
      item("Trička / vršky", "Oblečení", Math.min(days + 1, 7)),
      item("Kalhoty / kraťasy", "Oblečení", Math.max(2, Math.ceil(days / 3))),
      item("Oblečení na spaní", "Oblečení", 1),
      item("Mikina nebo lehká bunda", "Oblečení", 1),
      item("Pohodlné boty", "Obuv", 1),
      item("Kartáček a pasta", "Hygiena", 1),
      item("Deodorant", "Hygiena", 1),
      item("Kosmetika", "Hygiena", 1),
      item("Pravidelné léky", "Léky a zdraví", 1),
      item("Malá cestovní lékárnička", "Léky a zdraví", 1),
      item("Telefon", "Elektronika", 1),
      item("Nabíječka telefonu", "Elektronika", 1, 'Nabít'),
      item("Powerbanka", "Elektronika", 1, 'Nabít'),
      item("Sluneční brýle", "Na cestu", 1),
      item("Klíče od domu", "Na cestu", 1),
      item("Vynést odpadky", "Úkoly před odjezdem", 1),
      item("Zkontrolovat okna a dveře", "Úkoly před odjezdem", 1),
      item("Stáhnout mapy a doklady offline", "Úkoly před odjezdem", 1),
      ...transportItems(),
      ...tripTypeItems()
    ];
    if (children > 0) {
      items.push(
        item("Dětské doklady", "Děti", children),
        item("Dětské léky", "Děti", 1),
        item("Oblíbená hračka", "Děti", children),
        item("Sluchátka pro děti", "Děti", children, 'Nabít'),
        item("Zábava na cestu", "Děti", 1),
        item("Náhradní oblečení po ruce", "Děti", children),
        item("Dětské láhve na pití", "Děti", children)
      );
    }
    const seen = new Set();
    return items.filter(({ name, category }) => {
      const key = category + '|' + name.toLocaleLowerCase('cs-CZ');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  function newId() { return (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`); }
  function showToast(message) {
    const toast = $('#toast'); toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
  }
  function openTripForm({ trip = null, stay = null } = {}) {
    editingTrip = trip;
    formStay = stay;
    const form = $('#tripForm');
    form.reset();
    $('.muted', form).textContent = trip
      ? 'Rozpracovaný balicí seznam se při úpravě cesty zachová.'
      : 'Balicí seznam se při založení přizpůsobí údajům o cestě.';
    $('h2', form).textContent = trip ? 'Upravit cestu' : 'Kam se chystáte?';
    $('button[type="submit"]', form).textContent = trip ? 'Uložit změny' : 'Vytvořit cestu →';
    const start = new Date();
    start.setDate(start.getDate() + 14);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    const fields = form.elements;
    fields.start.value = trip?.start || stay?.start || dateISO(start);
    fields.end.value = trip?.end || stay?.end || dateISO(end);
    fields.end.min = fields.start.value;
    fields.name.value = trip?.name || stay?.hotel || '';
    fields.destination.value = trip?.destination || stay?.city || stay?.hotel || stay?.address || '';
    fields.type.value = trip?.type || 'Dovolená';
    fields.transport.value = trip?.transport || (stay ? 'Auto' : 'Letadlo');
    fields.baggage.value = trip?.baggage || 'Odbavený kufr';
    const adultCount = trip?.adults || trip?.people || 1;
    fields.adults.max = Math.max(10, adultCount);
    fields.adults.value = adultCount;
    fields.children.value = trip?.children || 0;
    fields.address.value = trip?.address || stay?.address || '';
    tripDialog.showModal();
  }

  function writeTrip(form) {
    const values = new FormData(form);
    const start = values.get('start');
    const end = values.get('end');
    const destination = values.get('destination').trim();
    if (!destination || !start || !end || end < start) {
      showToast('Zadejte destinaci a platný termín cesty.');
      return;
    }
    const adults = Number(values.get('adults'));
    const children = Number(values.get('children'));
    const details = {
      name: values.get('name').trim() || `Cesta do ${destination}`,
      destination, start, end, adults, children, people: adults + children,
      type: values.get('type'), transport: values.get('transport'), baggage: values.get('baggage'),
      address: values.get('address').trim()
    };
    if (editingTrip) {
      if (editingTrip.sharing && editingTrip.name !== details.name) {
        renameSharedTrip(editingTrip, details);
        return;
      }
      finishTripEdit(editingTrip, details);
      return;
    }
    addTrip(details, formStay);
  }

  async function renameSharedTrip(trip, details) {
    const submit = $('#tripForm button[type="submit"]');
    submit.disabled = true;
    try {
      await changeSharedList(trip, 'title', { title: details.name });
      finishTripEdit(trip, details);
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  }

  function finishTripEdit(trip, details) {
    Object.assign(trip, details);
    save();
    tripDialog.close();
    render();
    showToast('Změny uloženy. Stávající balicí seznam zůstal zachován.');
  }

  function addTrip(details, stay) {
    const trip = {
      ...details, id: newId(), created: Date.now(),
      items: starterItems(dayCount(details.start, details.end), details)
    };
    if (stay) {
      trip.hotel = stay.hotel;
      trip.bookingSignature = bookingSignature(stay);
      state.reservations = state.reservations.filter(item => item.id !== stay.id);
    }
    state.trips.push(trip);
    save();
    if (tripDialog.open) tripDialog.close();
    if (confirmDialog.open) confirmDialog.close();
    pendingStay = null;
    navTo(`trip-${trip.id}`);
    showToast('Cesta vytvořena. Balicí seznam je připravený.');
  }

  function findField(text, labels) {
    for (const label of labels) {
      const match = text.match(new RegExp(
        `^[ \\t]*(?:${label})(?:[ \\t]*[:–-][ \\t]*(?:\\r?\\n[ \\t]*)?|[ \\t]*\\r?\\n[ \\t]*|[ \\t]+)([^\\r\\n]{1,160})`, 'im'
      ));
      if (match) return match[1].trim();
    }
    return '';
  }
  function bookingSignature({ hotel, city, address, start, end }) {
    return JSON.stringify([hotel, city, address, start, end]
      .map(value => (value || '').toLocaleLowerCase('cs-CZ')));
  }

  function parseStay(text) {
    if (/\b(cancelled|canceled|cancellation confirmation|zrušen[ao]|storno rezervace|potvrzení zrušení)\b/i.test(text)) return null;
    const inLabel = '(?:check[ -]?in(?: date)?|příjezd|datum příjezdu|arrival(?: date)?)';
    const outLabel = '(?:check[ -]?out(?: date)?|odjezd|datum odjezdu|departure(?: date)?)';
    if ((text.match(new RegExp(`(?:^|\\n)\\s*${inLabel}\\b`, 'gim')) || []).length !== 1 || (text.match(new RegExp(`(?:^|\\n)\\s*${outLabel}\\b`, 'gim')) || []).length !== 1) return null;
    const startText = findField(text, [inLabel]);
    const endText = findField(text, [outLabel]);
    const startDate = parseDate(startText), endDate = parseDate(endText);
    if (!startDate || !endDate || endDate <= startDate || dateISO(endDate) < dateISO(new Date())) return null;
    const hotel = findField(text, ['název hotelu','hotel name','hotel(?! address| confirmation| reservation)','ubytování','property name','accommodation']);
    const city = findField(text, ['město','city','destinace','destination']);
    const address = findField(text, ['adresa hotelu','adresa','hotel address','address']);
    if (!hotel && !city && !address) return null;
    const stay = { id: newId(), hotel, city, address, start: dateISO(startDate), end: dateISO(endDate) };
    const signature = bookingSignature(stay);
    if (state.dismissedBookings?.includes(signature) ||
        state.reservations.some(item => bookingSignature(item) === signature) ||
        state.trips.some(trip => trip.bookingSignature === signature ||
          ((hotel || address) && trip.hotel === hotel && trip.address === address &&
            trip.start === stay.start && trip.end === stay.end))) return { duplicate: true };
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
    const destination = stay.city || stay.hotel || stay.address;
    addTrip({
      name: stay.hotel || `Cesta do ${destination}`, destination, address: stay.address,
      start: stay.start, end: stay.end, type: 'Dovolená', transport: 'Auto',
      adults: 1, children: 0, people: 1, baggage: 'Odbavený kufr'
    }, stay);
  }

  function sharingConfigured() {
    return /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(window.sbalenoSharing?.projectUrl || '') &&
      /^sb_publishable_[a-zA-Z0-9_-]+$/.test(window.sbalenoSharing?.publishableKey || '');
  }

  async function sharedRequest(access, operation, payload = {}) {
    if (!sharingConfigured()) throw new Error('Sdílení zatím není připojené.');
    if (!navigator.onLine) throw new Error('Pro úpravu společného seznamu se připojte k internetu.');
    const { projectUrl, publishableKey } = window.sbalenoSharing;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(projectUrl + '/rest/v1/rpc/sbaleno_list', {
        method: 'POST',
        headers: { apikey: publishableKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ list_id: access.id, access_key: access.key, operation, payload }),
        signal: controller.signal
      });
      if (!response.ok) throw new Error('Sdílený seznam se nepodařilo uložit nebo načíst. Zkuste to znovu.');
      const list = await response.json();
      if (!list) throw new Error('Platnost odkazu vypršela. Požádejte o novou pozvánku.');
      return list;
    } catch (error) {
      if (error.name === 'AbortError' || error instanceof TypeError) {
        throw new Error('Spojení se nepodařilo. Ověřte seznam a zkuste to znovu.');
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  function applySharedList(trip, list) {
    if (trip.sharing.revision >= list.revision) return false;
    trip.items = list.items;
    if (trip.sharedOnly) trip.name = list.title;
    trip.sharing.revision = list.revision;
    save();
    return true;
  }

  async function changeSharedList(trip, operation, payload) {
    if (trip.sharing.pending || shareWrites.has(trip.id)) {
      throw new Error('Seznam se právě ukládá. Zkuste to za chvíli.');
    }
    shareWrites.add(trip.id);
    try {
      const list = await sharedRequest(trip.sharing, operation, payload);
      applySharedList(trip, list);
    } finally {
      shareWrites.delete(trip.id);
    }
  }

  function showShareDialog(trip) {
    sharingTrip = trip;
    $('#shareMessage').hidden = true;
    const active = trip.sharing && !trip.sharing.pending;
    const configured = sharingConfigured();
    $('#shareIntro').textContent = configured
      ? 'Každý s pozvánkou může přidávat, odškrtávat a odebírat položky. Sdílí se název a balicí seznam.'
      : 'Sdílení zatím není připojené. Správce webu musí nastavit společné úložiště.';
    $('#startSharing').hidden = !configured || active;
    $('#invitePanel').hidden = !active;
    if (active) {
      const url = new URL(location.pathname, location.origin);
      url.hash = 'pozvanka=' + trip.sharing.id + '.' + trip.sharing.invite;
      $('#inviteLink').value = url.href;
    }
    if (!shareDialog.open) shareDialog.showModal();
  }

  async function startSharing() {
    const trip = sharingTrip;
    if (!trip || !sharingConfigured() || shareWrites.has(trip.id)) return;
    if (!trip.sharing) {
      trip.sharing = { id: crypto.randomUUID(), key: crypto.randomUUID(), invite: crypto.randomUUID(), pending: true };
      save();
    }
    shareWrites.add(trip.id);
    $('#startSharing').disabled = true;
    try {
      const list = await sharedRequest(trip.sharing, 'create', {
        invite: trip.sharing.invite, title: trip.name,
        items: trip.items.map(item => ({ ...item, quantity: item.quantity || 1 }))
      });
      delete trip.sharing.pending;
      applySharedList(trip, list);
      if (sharingTrip === trip && shareDialog.open) showShareDialog(trip);
      render();
    } catch (error) {
      shareMessage(error.message);
    } finally {
      $('#startSharing').disabled = false;
      shareWrites.delete(trip.id);
    }
  }

  async function rotateInvite() {
    const trip = sharingTrip;
    if (!trip?.sharing?.invite || shareWrites.has(trip.id)) return;
    if (!window.confirm('Zneplatnit současnou pozvánku? Druhá osoba bude potřebovat nový odkaz.')) return;
    const invite = crypto.randomUUID();
    $('#rotateInvite').disabled = true;
    try {
      await changeSharedList(trip, 'rotate', { invite });
      trip.sharing.invite = invite;
      save();
      if (sharingTrip === trip && shareDialog.open) showShareDialog(trip);
    } catch (error) {
      shareMessage(error.message);
    } finally {
      $('#rotateInvite').disabled = false;
    }
  }

  function invitation() {
    const uuid = '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}';
    const match = new RegExp('^#pozvanka=(' + uuid + ')\\.(' + uuid + ')$', 'i').exec(location.hash);
    if (!match) return;
    incomingInvite = { id: match[1], key: match[2] };
    $('#joinError').textContent = '';
    if (!joinDialog.open) joinDialog.showModal();
  }

  async function joinSharedList() {
    const access = incomingInvite;
    if (!access) return;
    $('#joinList').disabled = true;
    try {
      const list = await sharedRequest(access, 'get');
      let trip = state.trips.find(entry => entry.sharing?.id === access.id);
      if (!trip) {
        trip = { id: newId(), sharedOnly: true, name: list.title, items: [], sharing: access };
        state.trips.push(trip);
      }
      if (trip.sharedOnly && trip.sharing.key !== access.key) trip.sharing = access;
      applySharedList(trip, list);
      history.replaceState(null, '', location.pathname + location.search);
      joinDialog.close();
      navTo(`trip-${trip.id}`);
    } catch (error) {
      $('#joinError').textContent = error.message;
    } finally {
      $('#joinList').disabled = false;
    }
  }

  async function refreshSharedList() {
    const trip = state.trips.find(item => currentView === 'trip-' + item.id) ||
      (currentView === 'home' ? activeTrip() : null);
    if (!trip?.sharing || trip.sharing.pending || shareWrites.has(trip.id) ||
        shareReads.has(trip.id) || document.hidden || !navigator.onLine ||
        document.activeElement?.matches('#addItemForm input, #addItemForm button, .check-row input, .check-row button')) return;
    shareReads.add(trip.id);
    try {
      const list = await sharedRequest(trip.sharing, 'get');
      if (shareWrites.has(trip.id) ||
          document.activeElement?.matches('#addItemForm input, #addItemForm button, .check-row input, .check-row button')) return;
      if (applySharedList(trip, list) && (currentView === 'trip-' + trip.id || currentView === 'home')) render();
      const status = $('#sharedStatus');
      if (status && currentView === 'trip-' + trip.id) status.textContent = 'Společný seznam · online';
    } catch (error) {
      const status = $('#sharedStatus');
      if (status && currentView === 'trip-' + trip.id) status.textContent = error.message;
    } finally {
      shareReads.delete(trip.id);
    }
  }

  async function updateChecklist(trip, operation, payload, control) {
    const view = currentView;
    control.disabled = true;
    try {
      if (trip.sharing) {
        await changeSharedList(trip, operation, payload);
      } else {
        const item = trip.items.find(entry => entry.id === payload.id);
        if (operation === 'add') trip.items.push(payload.item);
        if (operation === 'remove') trip.items = trip.items.filter(entry => entry.id !== payload.id);
        if (operation === 'toggle' && item) item.done = payload.done;
        save();
      }
      if (currentView === view) render();
    } catch (error) {
      showToast(error.message);
      if (operation === 'toggle') {
        control.checked = Boolean(trip.items.find(item => item.id === payload.id)?.done);
      }
    } finally {
      control.disabled = false;
    }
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
      case 'share-trip': {
        const trip = state.trips.find(entry => entry.id === action.dataset.id);
        if (trip && !trip.sharedOnly) showShareDialog(trip);
        break;
      }
      case 'edit-trip': {
        const trip = state.trips.find(entry => entry.id === action.dataset.id);
        if (trip) openTripForm({ trip });
        break;
      }
      case 'edit-stay':
        confirmDialog.close();
        if (pendingStay) openTripForm({ stay: pendingStay });
        break;
      case 'confirm-stay': confirmStay(action.dataset.id); break;
      case 'dismiss-stay': {
        const stay = state.reservations.find(item => item.id === action.dataset.id);
        if (!stay) break;
        state.dismissedBookings ??= [];
        state.dismissedBookings.push(bookingSignature(stay));
        state.reservations = state.reservations.filter(item => item.id !== stay.id);
        save();
        render();
        showToast('Návrh rezervace byl skryt.');
        break;
      }
      case 'delete-item': {
        const trip = state.trips.find(entry => currentView === 'trip-' + entry.id);
        if (trip) void updateChecklist(trip, 'remove', { id: action.dataset.id }, action);
        break;
      }
    }
  });
  document.addEventListener('change', event => {
    if (event.target.matches('#tripForm [name="start"]')) {
      const endField = $('#tripForm [name="end"]');
      endField.min = event.target.value;
      if (endField.value < endField.min) endField.value = endField.min;
    }
    if (event.target.matches('[data-item]')) {
      const trip = state.trips.find(item => item.id === currentView.slice(5)) || activeTrip();
      const item = trip?.items.find(entry => entry.id === event.target.dataset.item);
      if (item) void updateChecklist(trip, 'toggle', { id: item.id, done: event.target.checked }, event.target);
    }
  });
  document.addEventListener('submit', event => {
    if (event.target.id === 'tripForm') { event.preventDefault(); writeTrip(event.target); }
    if (event.target.id === 'stayForm') {
      event.preventDefault();
      const parsed = parseStay(new FormData(event.target).get('message').trim());
      if (!parsed) { showToast('Nenašli jsme platný pobyt. Zkontrolujte hotel a oba termíny včetně roku.'); return; }
      if (parsed.duplicate) { showToast('Tento pobyt už máte v návrzích nebo cestách.'); return; }
      state.reservations.unshift(parsed); save(); stayDialog.close(); navTo('inbox'); showToast('Pobyt připravený ke kontrole.');
    }
    if (event.target.id === 'confirmForm') { event.preventDefault(); if (pendingStay) makeTripFromStay(pendingStay); }
    if (event.target.id === 'addItemForm') {
      event.preventDefault();
      const trip = state.trips.find(entry => currentView === 'trip-' + entry.id);
      const name = new FormData(event.target).get('item').trim();
      if (trip && name) {
        const item = { id: newId(), name, category: 'Moje položky', quantity: 1, done: false };
        void updateChecklist(trip, 'add', { item }, event.submitter || $('button', event.target));
      }
    }
  });
  $$('.close-dialog').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
  function shareMessage(message) {
    const status = $('#shareMessage');
    status.textContent = message;
    status.hidden = false;
  }

  $('#startSharing').addEventListener('click', startSharing);
  $('#rotateInvite').addEventListener('click', rotateInvite);
  $('#joinList').addEventListener('click', joinSharedList);
  $('#copyInvite').addEventListener('click', async () => {
    const field = $('#inviteLink');
    try {
      await navigator.clipboard.writeText(field.value);
      shareMessage('Pozvánka zkopírována.');
    } catch {
      field.select();
      shareMessage('Zkopírujte označený odkaz.');
    }
  });
  window.addEventListener('hashchange', invitation);
  window.addEventListener('online', refreshSharedList);
  window.addEventListener('offline', () => {
    const status = $('#sharedStatus');
    if (status) status.textContent = 'Poslední uložená verze · offline';
  });
  document.addEventListener('visibilitychange', refreshSharedList);
  window.setInterval(refreshSharedList, 4000);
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
  invitation();
})();
