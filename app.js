(() => {
  'use strict';
  const STORE = 'sbaleno-pwa-data-v1';

  let state = readState();
  let currentView = 'home';
  let pendingStay = null;
  let editingTrip = null;
  let formStay = null;
  let formTicket = null;
  let toastTimer;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const travel = travelTools({ $, $$, esc, sheet, button, save, render, showToast, newId,
    parseDate, dateISO, dayCount, folded, updateChecklist, openTripForm });
  const main = $('#main');
  const tripDialog = $('#tripDialog');
  const stayDialog = $('#stayDialog');
  const confirmDialog = $('#confirmDialog');

  const toast = $('#toast');
  document.addEventListener('close', () => document.body.append(toast), true);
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
    const months = { jan:0,feb:1,mar:2,apr:3,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11,january:0,february:1,march:2,april:3,may:4,june:5,july:6,august:7,september:8,october:9,november:10,december:11,leden:0,únor:1,unor:1,březen:2,brezen:2,duben:3,květen:4,kveten:4,červen:5,cerven:5,červenec:6,cervenec:6,srpen:7,září:8,zari:8,říjen:9,rijen:9,listopad:10,prosinec:11,ledna:0,února:1,března:2,dubna:3,května:4,června:5,července:6,srpna:7,října:9,listopadu:10,prosince:11 };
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
  state.templates ??= [];
  let filter = 'all';
  let grouping = 'category';
  let search = '';
  let previousTab = 'home';
  const rooms = {
    Pokoj: ['Nabíječky ze zásuvek', 'Věci ze skříně', 'Noční stolek a postel'],
    Koupelna: ['Kosmetika', 'Léky', 'Ručníky a sušení plavek'],
    'Trezor a recepce': ['Doklady a peníze', 'Klíče nebo karta pokoje', 'Účet a potvrzení'],
    'Lednice a balkon': ['Jídlo a pití', 'Sušící se oblečení', 'Dětské hračky']
  };
  const symbols = {
    mail: 'M2 5h20v14H2z M2 6l10 8L22 6',
    plus: 'M5 12h14M12 5v14',
    map: 'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3z M9 2v17 M15 5v17',
    home: 'M9 5l2 6 6 2-6 2-2 7-2-7-6-2 6-2z M18 1v7m-3-3h6 M20 15v6m-3-3h6',
    trips: 'M5 6h14v14H5z M9 6V2h6v4 M9 10v6m6-6v6M8 20v2m8-2v2',
    lists: 'M9 4H5v18h14V4h-4 M9 2h6v4H9z M8 11h1m3 0h4m-8 5h1m3 0h4',
    calendar: 'M3 5h18v16H3z M3 10h18M8 2v5m8-5v5M7 15l3 3 6-6',
    wallet: 'M21 7H3v13h18zM3 7l15-5v5m3 5h-6v4h6',
    back: 'M10 5l-7 7 7 7M3 12h18',
    bed: 'M2 20V5m20 15v-7H2m0 4h20M6 9h3v4H6zm6 4V8h7q3 0 3 5',
    share: 'M5 10v11h14V10M12 15V2m-5 5 5-5 5 5'
  };
  function icon(key) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${symbols[key]}"/></svg>`;
  }
  function button(action, title, id = '', style = '') {
    return `<button type="button" class="${style}" data-action="${action}" data-id="${esc(id)}">${title}</button>`;
  }
  function navTo(view) {
    if (['home','trips','lists'].includes(view)) previousTab = view;
    currentView = view;
    filter = 'all';
    grouping = 'category';
    search = '';
    render();
    window.scrollTo(0, 0);
    void refreshSharedList();
  }
  function render() {
    const draft = $('#addItemForm input')?.value;
    const active = currentView === 'inbox' ? 'home' : previousTab;
    $$('nav button').forEach(el => el.classList.toggle('active', el.dataset.view === active));
    if (currentView === 'home') renderHome();
    else if (currentView === 'trips') renderTrips();
    else if (currentView === 'lists') renderTemplates();
    else if (currentView === 'inbox') renderInbox();
    else renderDetail(currentView.slice(5));
    if ($('#forecast')) void travel.weather(selectedTrip());
    if (draft && $('#addItemForm input')) $('#addItemForm input').value = draft;
  }
  function heading(title, action = 'new-trip') {
    return `<div class="top">
      <button data-view="inbox" aria-label="Rezervace">${icon('mail')}</button>
      <button class="plus" data-action="${action}" aria-label="Přidat">${icon('plus')}</button>
    </div><h1>${title}</h1>`;
  }
  function progressCard(trip) {
    const done = trip.items.filter(item => item.done).length;
    const pct = progress(trip);
    const subtitle = trip.sharedOnly ? 'Společný seznam' : dateRange(trip.start, trip.end);
    const detail = currentView === 'trip-' + trip.id;
    const tag = detail ? 'div' : 'button';
    return `<${tag} class="progress" ${detail ? '' : 'data-view="trip-' + trip.id + '"'}>
      <span class="row"><span><strong>${esc(trip.destination || trip.name)}</strong>
      <small>${esc(subtitle)}</small></span><b style="--pct:${pct}%">${pct}%</b></span>
      <span class="row"><span>✓  ${done} hotovo</span><span>${trip.items.length - done} zbývá</span></span>
    </${tag}>`;
  }
  function folded(value) {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  function critical(trip) {
    return trip.items.filter(i => ['Doklady a peníze','Léky a zdraví'].includes(i.category) ||
      /\bpas(?:y|u)?\b|obcansky|doklad|leten|boarding|telefon|mobil|penezen|klice|lek|medication|charger|nabije/.test(folded(i.name)));
  }
  function itemRow(item, editable = false) {
    return `<div class="check-row"><label>
      <input type="checkbox" data-item="${item.id}" ${item.done ? 'checked' : ''}>
      <span>${esc(item.name)}${item.quantity > 1 ? ' · ' + item.quantity + '×' : ''}
      ${item.action && !item.done ? ' · ' + esc(item.action) : ''}
      ${editable ? '<small>' + [item.person,item.bag].filter(Boolean).map(esc).join(' · ') + '</small>' : ''}</span></label>
      ${editable ? button('edit-item','Upravit',item.id) : ''}</div>`;
  }
  function departure(trip, preview = false) {
    const items = critical(trip);
    return `<section><div class="row"><h3>Kritické položky</h3>
      <small>${items.filter(i => i.done).length}/${items.length}</small></div>
      ${items.slice(0,preview ? 6 : items.length).map(i => itemRow(i)).join('')}
      ${!items.length ? '<p>Žádné kritické položky.</p>' : ''}</section>`;
  }
  function shortcuts(trip) {
    if (trip.sharedOnly) return '';
    return `<div><h3>Rychlé akce</h3><div class="tiles">
      ${button('departure',icon('calendar')+'Den odjezdu',trip.id)}
      ${button('wallet',icon('wallet')+'Peněženka',trip.id)}
      ${button('return',icon('bed')+'Návrat',trip.id)}
    </div><div class="travel-actions">
      ${button('ticket','＋ Letenka',trip.id)}
      ${button('bags',icon('trips')+' Zavazadla',trip.id)}
    </div></div><section id="forecast"></section>`;
  }
  function renderHome() {
    const trip = activeTrip();
    const stay = state.reservations[0];
    main.innerHTML = heading('Sbaleno 4') + `
      <div class="row intro"><div><h2>Váš cestovní asistent</h2>
      <p>Jedno místo pro balení, lety, úkoly i návrat.</p></div><span class="plane">✈︎</span></div>`;
    if (stay) main.innerHTML += `<section class="booking">
      <div class="row"><strong>Pobyt z e-mailu</strong>${button('dismiss-stay','Skrýt',stay.id)}</div>
      <h2>${esc(stay.hotel || stay.city || stay.address)}</h2>
      <p>${[stay.city,stay.address].filter(Boolean).map(esc).join(' · ')}</p>
      <strong>${dateRange(stay.start,stay.end)}</strong>
      <small>Dovolená · 1 osoba · auto</small>
      ${button('quick-stay','Vytvořit cestu',stay.id,'primary')}
      ${button('review-stay','Upravit před uložením',stay.id)}</section>`;
    if (!trip) {
      if (!stay) main.innerHTML += `<section class="empty">${icon('map')}<h2>Začněte novou cestu</h2>
        <p>Načtěte letenku, vložte potvrzení pobytu nebo zadejte cestu ručně.</p>
        ${button('new-trip','＋ Přidat cestu','','primary')}</section>`;
      const guest = state.trips.find(t => t.sharedOnly);
      if (guest) main.innerHTML += progressCard(guest);
      return;
    }
    const today = dateISO(new Date());
    const phase = today === trip.start ? ['Dnes odjíždíte','Zkontrolujte kritické položky','departure']
      : today === trip.end ? ['Dnes se vracíte','Zkontrolujte hotelový pokoj','return']
      : today > trip.start ? ['Jste na cestě','Hotel a itinerář','wallet']
      : ['Příprava cesty',remaining(trip),'open-trip'];
    main.innerHTML += button(phase[2], icon('calendar') + `<span>${phase[0]}<small>${phase[1]}</small></span>›`,trip.id,'choice') +
      progressCard(trip) + shortcuts(trip) + departure(trip,true);
  }
  function renderTrips() {
    const sorted = [...state.trips].sort((a,b) => (a.start || '').localeCompare(b.start || ''));
    const today = dateISO(new Date());
    const upcoming = sorted.filter(t => t.end >= today);
    const past = sorted.filter(t => t.end < today).reverse();
    const compact = (label, trips) => trips.length ? `<div><h3>${label}</h3>
      ${trips.map(t => button('open-trip',icon('trips') +
        `<span>${esc(t.name)}<small>${t.sharedOnly ? 'Společný seznam' : dateRange(t.start,t.end)} · ${progress(t)} %</small></span>›`, t.id, 'choice')).join('')}</div>` : '';
    main.innerHTML = heading('Sbaleno') +
      (upcoming.length ? '<h3>Nejbližší cesta</h3>' + progressCard(upcoming[0]) : '') +
      compact('Další cesty',upcoming.slice(1)) + compact('Sdílené seznamy',sorted.filter(t => t.sharedOnly)) +
      compact('Minulé cesty',past) +
      (sorted.length ? '' : button('new-trip','Vytvořit první cestu','','primary'));
  }
  function renderTemplates() {
    main.innerHTML = heading('Moje seznamy','template') + (state.templates.length ?
      state.templates.map(t => `<section><h2>${esc(t.name)}</h2><p>${t.items.length} ${t.items.length === 1 ? 'položka' : t.items.length < 5 ? 'položky' : 'položek'}</p>
        <div class="row">${button('template','Upravit',t.id)}${button('use','Použít pro cestu',t.id)}</div></section>`).join('') :
      `<section class="empty">${icon('lists')}<h2>Žádné vlastní seznamy</h2>
      <p>Vytvořte si seznam pro opakované služební cesty, lyžování nebo rodinnou dovolenou.</p>
      ${button('template','Vytvořit seznam','','primary')}</section>`);
  }
  function renderInbox() {
    main.innerHTML = `<button data-view="home">‹ Dnes</button><h1>Ubytování z e-mailu</h1>
      ${button('new-stay','Vložit potvrzení','','primary')}
      ${state.reservations.map(t => `<section><h2>${esc(t.hotel || t.city || t.address)}</h2>
        <p>${dateRange(t.start,t.end)}</p><div class="row">${button('dismiss-stay','Skrýt',t.id)}
        ${button('confirm-stay','Zkontrolovat',t.id)}</div></section>`).join('')}
      <p>Zkopírujte text potvrzení z e-mailu včetně data příjezdu a odjezdu s rokem.</p>`;
  }
  function renderDetail(id) {
    const trip = state.trips.find(t => t.id === id);
    if (!trip) return navTo('trips');
    main.innerHTML = `<div class="row"><button data-view="${previousTab}">‹ Zpět</button>
      ${trip.sharedOnly ? '' : button('edit-trip','Upravit cestu',id) + button('share-trip',icon('share')+' Sdílet',id)}</div>
      <h1>${esc(trip.name)}</h1>${progressCard(trip)}
      ${trip.sharing && !trip.sharing.pending ? '<small id="sharedStatus" role="status">Společný seznam</small>' : ''}
      ${shortcuts(trip)}
      <input type="search" id="search" placeholder="Hledat v seznamu" value="${esc(search)}">
      <div class="segments">${['Vše','Zbývá','Hotovo'].map((title,i) =>
        button('filter',title,['all','remaining','done'][i],filter === ['all','remaining','done'][i] ? 'selected' : '')).join('')}</div>
      <select id="group" aria-label="Seskupit podle">
        <option value="category">Podle kategorie</option><option value="person">Podle cestujícího</option>
        <option value="bag">Podle zavazadla</option></select>
      <form class="row" id="addItemForm"><input name="item" maxlength="200" placeholder="Vlastní položka" required><button>Přidat</button></form>
      <div id="sections"></div>
      ${button('save-template','Uložit jako vlastní seznam',id)}
      ${!trip.sharing ? button('delete-trip','Smazat cestu',id,'danger') : ''}`;
    $('#group').value = grouping;
    renderSections(trip);
  }
  function renderSections(trip) {
    const groups = new Map();
    for (const item of trip.items) {
      if (filter !== 'all' && item.done !== (filter === 'done')) continue;
      if (!folded([item.name,item.category,item.person,item.bag].join(' ')).includes(folded(search))) continue;
      const key = item[grouping] || (grouping === 'bag' ? 'Bez zavazadla' : 'Společné');
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(itemRow(item,!trip.sharing));
    }
    $('#sections').innerHTML = Array.from(groups, ([name,rows]) =>
      `<section><h3>${esc(name)}</h3>${rows.join('')}</section>`).join('') || '<p>Žádné odpovídající položky.</p>';
    if (trip.sharing) {
      $$('#sections .check-row').forEach(row => {
        row.insertAdjacentHTML('beforeend',button('delete-item','Odebrat',$('input',row).dataset.item));
      });
    }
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
    ($('dialog[open]') || document.body).append(toast); toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
  }
  function openTripForm({ trip = null, stay = null, ticket = null } = {}) {
    editingTrip = trip;
    formStay = stay;
    formTicket = ticket;
    const form = $('#tripForm');
    form.reset();
    $('#templateChoice').hidden = Boolean(trip);
    form.elements.template.innerHTML = '<option value="">Žádný</option>' +
      state.templates.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
    $('.muted', form).textContent = trip
      ? 'Rozpracovaný balicí seznam se při úpravě cesty zachová.'
      : 'Balicí seznam se při založení přizpůsobí údajům o cestě.';
    if (ticket) $('.muted',form).textContent = 'Z letenky jsme doplnili cíl a termín. Zkontrolujte město a datum návratu.';
    $('h2', form).textContent = trip ? 'Upravit cestu' : 'Kam se chystáte?';
    $('button[type="submit"]', form).textContent = trip ? 'Uložit změny' : 'Vytvořit cestu →';
    const start = new Date();
    start.setDate(start.getDate() + 14);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    const fields = form.elements;
    fields.start.value = trip?.start || stay?.start || ticket?.start || dateISO(start);
    fields.end.value = trip?.end || stay?.end || ticket?.end || dateISO(end);
    fields.end.min = fields.start.value;
    fields.name.value = trip?.name || stay?.hotel || '';
    fields.destination.value = trip?.destination || ticket?.destination || stay?.city || stay?.hotel || stay?.address || '';
    fields.type.value = trip?.type || 'Dovolená';
    fields.transport.value = trip?.transport || (stay ? 'Auto' : 'Letadlo');
    fields.baggage.value = trip?.baggage || (ticket?.limits.length &&
      !ticket.limits.some(b => b.kind === 'Odbavený kufr') ? 'Pouze příruční' : 'Odbavený kufr');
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
      name: values.get('name').trim() || destination,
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
    addTrip(details, formStay, values.get("template"), formTicket);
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
    if (trip.destination !== details.destination) delete trip.weatherCity;
    Object.assign(trip, details);
    save();
    tripDialog.close();
    render();
    showToast('Změny uloženy. Stávající balicí seznam zůstal zachován.');
  }

  function addTrip(details, stay, templateId, ticket = null) {
    const trip = {
      ...details, id: newId(), created: Date.now(),
      items: starterItems(dayCount(details.start, details.end), details)
    };
    const template = state.templates.find(t => t.id === templateId);
    for (const item of template?.items || []) {
      if (!trip.items.some(i => folded(i.name) === folded(item.name))) {
        trip.items.push({...item,id:newId(),done:false});
      }
    }
    if (stay) {
      trip.hotel = stay.hotel;
      trip.bookingSignature = bookingSignature(stay);
      state.reservations = state.reservations.filter(item => item.id !== stay.id);
    }
    if (ticket) {
      trip.flights = ticket.flights;
      travel.applyLimits(trip,ticket.limits);
    }
    if (!trip.bags?.length) {
      const kind = trip.baggage === 'Pouze příruční' ? 'Příruční zavazadlo' :
        trip.transport === 'Auto' ? 'Auto / střešní box' : 'Odbavený kufr';
      travel.applyLimits(trip,[{kind,count:1,limit:0,size:''}]);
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
      name: stay.hotel || destination, destination, address: stay.address,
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
    const previous = new Map((trip.items || []).map(item => [item.id, item]));
    trip.items = list.items.map(item => ({
      ...item, person: previous.get(item.id)?.person, bag: previous.get(item.id)?.bag
    }));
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
        items: trip.items.map(({id, name, category, quantity, action, done}) =>
          ({id, name, category, quantity: quantity || 1, action, done}))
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
    const input = operation === 'add' && $('#addItemForm input');
    if (input) input.disabled = true;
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
      if (currentView === view) {
        if (operation === 'add' && control.form?.id === 'addItemForm') $('#addItemForm').reset();
        render();
        if ($('#sheet').open && $('#sheet [data-item]')) sheet('Den odjezdu',departure(trip));
      }
    } catch (error) {
      showToast(error.message);
      if (operation === 'toggle') {
        control.checked = Boolean(trip.items.find(item => item.id === payload.id)?.done);
      }
    } finally {
      control.disabled = false;
      if (input) input.disabled = false;
    }
  }

  function selectedTrip() {
    return state.trips.find(t => currentView === 'trip-' + t.id) || activeTrip();
  }
  function sheet(title, content) {
    const dialog = $('#sheet');
    dialog.innerHTML = `<div class="row"><h2>${esc(title)}</h2><button data-action="close">Zavřít</button></div>${content}`;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function wizard() {
    sheet('Nová cesta',`<h1>Jak chcete vytvořit cestu?</h1>
      ${button('new-stay',icon('mail')+'<span>Ubytování z e-mailu<small>Vložit text potvrzení</small></span>›','','choice featured')}
      ${button('ticket',icon('trips')+'<span>Nahrát letenku<small>PDF, fotografie nebo text</small></span>›','','choice')}
      ${button('manual',icon('map')+'<span>Vytvořit cestu ručně<small>Termín, doprava a cestující</small></span>›','','choice')}
      ${button('choose-template',icon('lists')+'<span>Použít můj seznam<small>Začít z vlastní šablony</small></span>›','','choice')}`);
  }
  function templateForm(template, source) {
    const items = template?.items || source?.items || [];
    sheet('Můj seznam',`<form id="templateForm" data-id="${template?.id || ''}">
      <label>Název<input name="title" value="${esc(template?.name || source?.name || '')}" required></label>
      <label>Každou položku napište na nový řádek<textarea name="lines" rows="9" required>${esc(items.map(i => i.name).join('\n'))}</textarea></label>
      <button class="primary">Uložit seznam</button>
      ${template ? button('remove-template','Smazat seznam',template.id,'danger') : ''}</form>`);
    $('#templateForm').onsubmit = event => {
      event.preventDefault();
      const fields = event.target.elements;
      const name = fields.title.value.trim();
      const names = [...new Set(fields.lines.value.split('\n').map(n => n.trim()).filter(Boolean))];
      if (!name || !names.length) return;
      const entries = names.map(title => {
        const original = items.find(i => i.name === title);
        return {name:title,category:original?.category || 'Moje položky',quantity:original?.quantity || 1};
      });
      if (template) Object.assign(template,{name,items:entries});
      else state.templates.unshift({id:newId(),name,items:entries});
      save();
      $('#sheet').close();
      render();
      showToast('Seznam uložen');
    };
  }
  function itemEditor(trip,item) {
    travel.ensureBags(trip);
    sheet('Upravit položku',`<form id="itemEditor">
      <label>Název<input name="title" maxlength="200" value="${esc(item.name)}" required></label>
      <label>Počet<input name="quantity" type="number" min="1" max="99999" required value="${item.quantity || 1}"></label>
      <label>Kategorie<input name="category" value="${esc(item.category)}" maxlength="80"></label>
      <label>Cestující<input name="person" value="${esc(item.person)}" placeholder="Společné"></label>
      <label>Zavazadlo<input list="bagNames" name="bag" value="${esc(item.bag)}" placeholder="Například modrý kufr"></label>
      <datalist id="bagNames">${trip.bags.map(b => `<option value="${esc(b.name)}"></option>`).join('')}</datalist>
      <button class="primary">Uložit</button>${button('delete-item','Odebrat položku',item.id,'danger')}</form>`);
    $('#itemEditor').onsubmit = event => {
      event.preventDefault();
      const fields = event.target.elements;
      if (!fields.title.value.trim()) return;
      Object.assign(item,{name:fields.title.value.trim(),quantity:Number(fields.quantity.value),
        category:fields.category.value.trim() || 'Ostatní',person:fields.person.value.trim(),bag:fields.bag.value.trim()});
      save();
      $('#sheet').close();
      render();
    };
  }
  function returnCheck(trip) {
    trip.roomChecks ??= {};
    sheet('Kontrola před návratem',Object.entries(rooms).map(([title,names]) =>
      `<h3>${title}</h3>${names.map(name => `<div class="check-row"><label>
        <input type="checkbox" data-room="${name}" ${trip.roomChecks[name] ? 'checked' : ''}><span>${name}</span></label></div>`).join('')}`).join(''));
  }
  function wallet(trip) {
    sheet('Cestovní peněženka',`<h3>Ubytování</h3><p>${[trip.destination,trip.hotel,trip.address].filter(Boolean).map(esc).join(' · ')}</p>
      <h3>${esc(trip.transport)}</h3><p>${dateRange(trip.start,trip.end)}</p>
      ${travel.itinerary(trip)}
      <form id="travelNotes"><label>Itinerář a poznámky<textarea name="notes" rows="6" placeholder="Číslo letu, odjezd vlaku…">${esc(trip.notes)}</textarea></label>
      <button class="primary">Uložit</button></form>`);
    $('#travelNotes').onsubmit = event => {
      event.preventDefault();
      trip.notes = event.target.elements.notes.value;
      save();
      $('#sheet').close();
    };
  }
  document.addEventListener('input',event => {
    if (event.target.id === 'search') {
      search = event.target.value;
      renderSections(selectedTrip());
    }
  });

  document.addEventListener('click', event => {
    const viewButton = event.target.closest('[data-view]');
    if (viewButton) { event.preventDefault(); navTo(viewButton.dataset.view); return; }
    const action = event.target.closest('[data-action]');
    if (!action) return;
    const {action:key,id} = action.dataset;
    if (travel.action(key,key === 'ticket' && !id ? null : selectedTrip(),id)) return;
    switch (action.dataset.action) {
      case 'new-trip': wizard(); break;
      case 'manual': $('#sheet').close(); openTripForm(); break;
      case 'close': $('#sheet').close(); break;
      case 'choose-template': $('#sheet').close(); navTo('lists'); break;
      case 'template': templateForm(state.templates.find(t => t.id === action.dataset.id)); break;
      case 'save-template': templateForm(null,selectedTrip()); break;
      case 'remove-template':
        if (confirm('Smazat vlastní seznam?')) {
          state.templates = state.templates.filter(t => t.id !== action.dataset.id);
          save();
          $('#sheet').close();
          render();
        }
        break;
      case 'use':
        openTripForm();
        $('#tripForm').elements.template.value = action.dataset.id;
        break;
      case 'quick-stay': makeTripFromStay(state.reservations[0]); break;
      case 'review-stay': openTripForm({stay: state.reservations[0]}); break;
      case 'wallet': wallet(selectedTrip()); break;
      case 'return': returnCheck(selectedTrip()); break;
      case 'departure': sheet('Den odjezdu',departure(selectedTrip())); break;
      case 'filter':
        filter = action.dataset.id;
        render();
        break;
      case 'edit-item': {
        const trip = selectedTrip();
        itemEditor(trip,trip.items.find(item => item.id === action.dataset.id));
        break;
      }
      case 'new-stay': $('#sheet').close(); $('#stayForm').reset(); stayDialog.showModal(); break;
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
      case 'delete-trip':
        if (confirm('Smazat tuto cestu včetně seznamu?')) {
          state.trips = state.trips.filter(t => t.id !== action.dataset.id);
          save();
          navTo('trips');
        }
        break;
      case 'delete-item': {
        $('#sheet').close();
        const trip = state.trips.find(entry => currentView === 'trip-' + entry.id);
        if (trip) void updateChecklist(trip, 'remove', { id: action.dataset.id }, action);
        break;
      }
    }
  });
  document.addEventListener('change', event => {
    if (event.target.id === 'group') {
      grouping = event.target.value;
      renderSections(selectedTrip());
    }
    if (event.target.dataset.room) {
      selectedTrip().roomChecks[event.target.dataset.room] = event.target.checked;
      save();
    }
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
  $('nav').innerHTML = [['home','Dnes'],['trips','Cesty'],['lists','Moje seznamy']]
    .map(([key,title]) => `<button data-view="${key}">${icon(key)}${title}</button>`).join('');
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
  render();
  invitation();
})();
