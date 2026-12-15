// Travel tools share the app's local trip model and checklist operations.
function travelTools({ $, $$, esc, sheet, button, save, render, showToast, newId,
                       parseDate, dateISO, dayCount, folded, updateChecklist, openTripForm }) {
  const kinds = ['Malé osobní zavazadlo', 'Příruční zavazadlo', 'Odbavený kufr',
                 'Batoh', 'Auto / střešní box', 'Společná taška'];
  const airportCities = {
    PRG:'Praha', VIE:'Vídeň', ZRH:'Curych', PMI:'Palma', BCN:'Barcelona', MAD:'Madrid',
    LIS:'Lisabon', CDG:'Paříž', ORY:'Paříž', LHR:'Londýn', LGW:'Londýn', STN:'Londýn',
    FCO:'Řím', AMS:'Amsterdam', JFK:'New York', DXB:'Dubaj', MUC:'Mnichov', FRA:'Frankfurt'
  };

  function parseTicket(raw) {
    const text = raw.slice(0,80000).replace(/\s+/g,' ').toUpperCase();
    const matches = [...text.matchAll(/\b([A-Z][A-Z0-9]|[0-9][A-Z])\s?(\d{1,4})\b(?![.:/]\d)/g)]
      .filter(m => !['DO','KG','CM','AT','TO','IN','ON','OF'].includes(m[1]));
    const flights = [];
    for (const [i,m] of matches.entries()) {
      const after = text.slice(m.index + m[0].length, Math.min(m.index+260,matches[i+1]?.index ?? text.length));
      const before = text.slice(Math.max(0,m.index-110),m.index);
      const routePattern = /\b([A-Z]{3})(?:\s*(?:-+>|→|–|—|-|\/|TO)\s*|\s+)([A-Z]{3})\b/;
      const route = after.match(routePattern) || before.match(routePattern);
      const airports = [...after.matchAll(/\b[A-Z]{3}\b/g)].map(x => x[0])
        .filter(x => !/^(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|THE|AND|BAG|TAX|FOR|AIR)$/.test(x));
      const from = route?.[1] || airports[0];
      const to = route?.[2] || airports[1];
      if (!from || !to || from === to) continue;
      const times = [...after.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)]
        .map(t => t[1].padStart(2,'0') + ':' + t[2]);
      const prefixDate = before.match(/(?:\d{1,2}[.\s-]*[A-Z]{3,9}[.\s-]*20\d{2}|\d{1,2}\.\d{1,2}\.20\d{2}|20\d{2}-\d{2}-\d{2})[ ,:–-]*$/);
      const date = parseDate(prefixDate?.[0]) || parseDate(after) || parseDate(before);
      const number = m[1]+m[2];
      if (!date && !times.length && !route) continue;
      const fare = after.match(/\b(?:PREMIUM ECONOMY|ECONOMY|BUSINESS|FIRST)(?: (?:LIGHT|CLASSIC|FLEX|BASIC|STANDARD))?\b/);
      flights.push({number,from,to,date:date ? dateISO(date) : '',depart:times[0] || '',
        arrive:times[1] || '',fare:fare?.[0] || ''});
    }
    const bags = [];
    for (const line of folded(raw).split(/[\n;]+/)) {
      const type = /check(ed|[ -]?in)|odbaven|hold baggage/.test(line) ? 2 :
        /carry[ -]?on|hand baggage|cabin|priruc/.test(line) ? 1 :
        /personal item|osobni zavazadlo/.test(line) ? 0 : -1;
      if (type < 0 || bags.some(b => b.kind === kinds[type])) continue;
      const kg = line.match(/(\d{1,3}(?:[.,]\d)?)\s*kg/);
      const size = line.match(/(?:\d{2,3}\s*[x×]\s*\d{2,3}\s*[x×]\s*)?\d{2,3}\s*cm/);
      const count = line.match(/\b(\d{1,2})\s*(?:x|×|pc|ks|pieces?)\b/);
      if ((!kg && !size && !count) || count?.[1] === '0') continue;
      bags.push({kind:kinds[type],count:Math.min(12,Number(count?.[1] || 1)),
        limit:kg ? Number(kg[1].replace(',','.')) : 0,size:size?.[0] || ''});
    }
    return {flights,bags};
  }

  async function readTicket(file, status) {
    if (file.size > 20000000) throw Error('Vyberte soubor do 20 MB.');
    if (/\.txt$/i.test(file.name)) return file.text();
    const asset = name => new URL('reader/'+name,document.baseURI).href;
    let worker, pdf;
    async function recognize(image) {
      status.textContent = 'Rozpoznávám text na zařízení…';
      if (!worker) {
        await import('./reader/tesseract.min.js');
        worker = await window.Tesseract.createWorker('eng', 1, {
          workerPath:asset('worker.min.js'), corePath:asset('tesseract-core-lstm.wasm.js'),
          langPath:asset(''), workerBlobURL:false
        });
      }
      return (await worker.recognize(image)).data.text;
    }
    try {
      if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return await recognize(file);
      const reader = await import('./reader/pdf.mjs');
      reader.GlobalWorkerOptions.workerSrc = asset('pdf.worker.mjs');
      pdf = await reader.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise;
      if (pdf.numPages > 12) throw Error('Vyberte PDF s nejvýše 12 stranami.');
      const pages = [];
      for (let n=1; n<=pdf.numPages; n++) {
        status.textContent = `Čtu stranu ${n} z ${pdf.numPages}…`;
        const page = await pdf.getPage(n);
        const content = await page.getTextContent();
        let text = content.items.map(i => (i.str || '') + (i.hasEOL ? '\n' : ' ')).join('');
        if (text.trim().length < 25) {
          const base = page.getViewport({scale:1});
          const viewport = page.getViewport({scale:1900/Math.max(base.width,base.height)});
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
          text = await recognize(canvas);
          canvas.width = 0;
        }
        pages.push(text);
        page.cleanup();
      }
      return pages.join('\n');
    } finally {
      await worker?.terminate();
      await pdf?.destroy();
    }
  }

  function ticket(trip) {
    sheet('Letenky a zavazadla',`<p>Načtěte letenku nebo vložte její text. Soubor se zpracuje na zařízení.</p>
      <label>PDF, fotografie nebo snímek obrazovky<input type="file" id="documentInput" accept="image/*,.pdf,.txt"></label>
      <label>Text letenky<textarea id="sourceTicket" rows="5" placeholder="LX1483 PRG → ZRH, 05.08.2027 06:20–07:45"></textarea></label>
      <p role="status" id="readerStatus"></p>
      <button class="primary" id="readFlights">Rozpoznat lety</button>
      <button id="manualFlight">Zadat let ručně</button>`);
    const input = $('#documentInput');
    const source = $('#sourceTicket');
    const status = $('#readerStatus');
    const read = $('#readFlights');
    read.onclick = () => {
      const result = parseTicket(source.value);
      if (!result.flights.length) {
        status.textContent = 'Let se nepodařilo rozpoznat. Ověřte číslo letu a kódy letišť nebo zadejte let ručně.';
        return;
      }
      flightEditor(trip,result);
    };
    $('#manualFlight').onclick = () => flightEditor(trip,{flights:[{}],bags:[]});
    input.onchange = async () => {
      if (!input.files.length) return;
      input.disabled = read.disabled = true;
      status.textContent = 'Načítám dokument…';
      try {
        source.value = await readTicket(input.files[0],status);
        if (input.isConnected && $('#sheet').open) read.onclick();
      } catch (error) {
        status.textContent = error?.message?.startsWith('Vyberte') ? error.message :
          'Dokument nelze přečíst. Zkuste jiný soubor nebo vložte text.';
      } finally {
        input.disabled = read.disabled = false;
      }
    };
  }

  function field(label,key,value='',type='text',attrs='') {
    return `<label>${label}<input name="${key}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
  }
  function flightRow(f) {
    return `<fieldset class="flight"><legend>Let</legend>
      ${field('Číslo letu','number',f.number,'text','required maxlength="12"')}
      ${field('Odlet dne','date',f.date,'date','required')}
      ${field('Odkud','from',f.from,'text','required pattern="[a-zA-Z]{3}" placeholder="PRG"')}
      ${field('Kam','to',f.to,'text','required pattern="[a-zA-Z]{3}" placeholder="ZRH"')}
      ${field('Odlet','depart',f.depart,'time')}
      ${field('Přílet','arrive',f.arrive,'time')}
      ${field('Třída / tarif','fare',f.fare)}
      <button type="button" class="danger">Odebrat let</button></fieldset>`;
  }

  function flightEditor(trip,{flights,bags},edit=false) {
    sheet('Kontrola letů',`<p>Zkontrolujte pořadí, místní časy, termíny a limity zavazadel.</p>
      <form id="itinerary"><div id="segments">${flights.map(flightRow).join('')}</div>
      <button type="button" id="extraFlight">＋ Další let</button>
      ${bags.map(b => `<label><input type="checkbox" checked class="allowance">
        ${b.count}× ${b.kind} ${b.limit ? b.limit+' kg' : ''} ${esc(b.size)}</label>`).join('')}
      <p role="status"></p><button class="primary">${trip ? 'Uložit do peněženky' : 'Pokračovat k cestě'}</button></form>`);
    const form = $('#itinerary');
    $('#extraFlight').onclick = () => $('#segments').insertAdjacentHTML('beforeend',flightRow({}));
    $('#segments').onclick = e => {
      if (e.target.matches('button')) e.target.closest('fieldset').remove();
    };
    form.onsubmit = e => {
      e.preventDefault();
      const legs = edit ? [] : [...(trip?.flights || [])];
      const error = $('p',form);
      if (!edit && !$('.flight',form)) {
        error.textContent = 'Přidejte alespoň jeden let.';
        return;
      }
      for (const row of $$('.flight',form)) {
        const f = Object.fromEntries($$('input',row).map(el => [el.name,el.value.trim().toUpperCase()]));
        if (!f.number || f.from === f.to) {
          error.textContent = 'Zkontrolujte číslo letu a letiště.';
          return;
        }
        if (!legs.some(l => l.number === f.number && l.date === f.date && l.from === f.from && l.to === f.to)) legs.push(f);
      }
      legs.sort((a,b) => a.date.localeCompare(b.date));
      const limits = bags.filter((b,i) => $$('.allowance',form)[i].checked);
      $('#sheet').close();
      if (trip) {
        trip.flights = legs;
        applyLimits(trip,limits);
        save();
        render();
        showToast('Itinerář uložen');
        return;
      }
      const last = legs.at(-1);
      const outbound = legs.filter(l => l.date === legs[0].date);
      const destination = last.date === legs[0].date && last.to === legs[0].from
        ? legs[Math.floor((legs.length-1)/2)].to : outbound.at(-1).to;
      openTripForm({ticket:{flights:legs,limits,destination:airportCities[destination] || destination,
        start:legs[0].date,end:last.date}});
    };
  }


  function itinerary(trip) {
    return (trip.flights || []).map((f,i,legs) => {
      const next = legs[i+1];
      let transfer = '';
      if (next && f.to === next.from && f.arrive && next.depart && f.date === next.date) {
        const minutes = t => Number(t.slice(0,2))*60 + Number(t.slice(3));
        const gap = minutes(next.depart) - minutes(f.arrive);
        if (gap > 0) transfer = `Přestup ${Math.floor(gap/60)} h ${gap%60} min`;
      }
      return `<section><strong>${esc(f.number)} · ${esc(f.from)} → ${esc(f.to)}</strong>
        <p>${new Date(f.date+'T12:00').toLocaleDateString('cs-CZ')} · ${esc(f.depart || '—')} – ${esc(f.arrive || '—')}</p>
        <small>${esc(f.fare)}</small><small>${transfer}</small></section>`;
    }).join('') + button('ticket','＋ Přidat letenku',trip.id) +
      (trip.flights?.length ? button('edit-flights','Upravit lety',trip.id) : '');
  }

  function ensureBags(trip) {
    trip.bags ??= [];
    for (const {bag} of trip.items) {
      if (bag && !trip.bags.some(b => b.name === bag)) {
        trip.bags.push({id:newId(),name:bag,kind:kinds[5],owner:'',limit:0,size:'',weight:0});
      }
    }
  }
  function applyLimits(trip, limits) {
    ensureBags(trip);
    for (const {kind,count,limit,size} of limits) {
      const existing = trip.bags.filter(b => b.kind === kind);
      for (let i=0; i<count; i++) {
        const bag = existing[i];
        if (bag) {
          if (limit) bag.limit = limit;
          if (size) bag.size = size;
          continue;
        }
        let name = kind;
        let n = 1;
        while (trip.bags.some(b => b.name === name)) name = kind+' '+(++n);
        trip.bags.push({id:newId(),name,kind,owner:'',weight:0,limit,size});
      }
    }
  }
  // Render once at 12 pixels/mm so preview, print and PDF have identical line breaks.
  function drawTag(canvas, data) {
    canvas.width = 1020;
    canvas.height = 660;
    const c = canvas.getContext('2d');
    c.fillStyle = 'white';
    c.fillRect(0,0,1020,660);
    c.strokeStyle = '#172d50';
    c.lineWidth = 3;
    c.strokeRect(2,2,1016,656);
    c.fillStyle = '#123d82';
    c.fillRect(0,0,1020,65);
    c.textBaseline = 'top';
    let valid = true;
    function text(value,y,size,weight=500,color='#142745',rows=1,width=928,x=46) {
      if (!value) return;
      for (let font=size; font>=24; font--) {
        c.font = weight+' '+font+'px Arial, sans-serif';
        const lines = [''];
        for (const word of value.trim().split(/\s+/)) {
          const line = (lines.at(-1)+' '+word).trim();
          if (c.measureText(line).width <= width) lines[lines.length-1] = line;
          else lines.push(word);
        }
        if (lines.length > rows || lines.some(l=>c.measureText(l).width>width)) continue;
        c.fillStyle = color;
        lines.forEach((line,i)=>c.fillText(line,x,y+i*(font+4)));
        return;
      }
      valid = false;
      c.fillStyle = '#ab2020';
      c.fillText('Zkraťte text',x,y);
    }
    text('LUGGAGE TAG',17,31,700,'white');
    text(data.dates,18,29,700,'white',1,620,361);
    text('DESTINATION',83,24,700,'#225793');
    text(data.destination.toUpperCase(),114,48,800);
    text(data.hotel,174,32,500,'#142745',3);
    c.fillStyle = '#bac8da';
    c.fillRect(46,296,928,2);
    text('OWNER  /  CONTACT',315,24,700,'#225793');
    text(data.traveler || '—',349,40,700);
    text([data.phone,data.email].filter(Boolean).join('   •   '),401,32,500,'#142745',2);
    if (data.include) {
      text('HOME ADDRESS',493,24,700,'#225793');
      text(data.home,527,32,500,'#142745',3);
    } else {
      text('If found, please contact the owner.',550,31,500,'#225793');
    }
    return valid;
  }

  // One JPEG resource is reused for every copy on a single A4 page.
  function tagPDF(canvas,copies) {
    const jpeg = atob(canvas.toDataURL('image/jpeg',0.98).split(',')[1]);
    const pt = mm => (mm*72/25.4).toFixed(4);
    let commands = '';
    for (let i=0; i<copies; i++) {
      commands += `q ${pt(85)} 0 0 ${pt(55)} ${pt(16+93*(i%2))} ${pt(220.5-63*Math.floor(i/2))} cm /Tag Do Q\n`;
    }
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pt(210)} ${pt(297)}] /Resources << /XObject << /Tag 4 0 R >> >> /Contents 5 0 R >>`,
      `<< /Type /XObject /Subtype /Image /Width 1020 /Height 660 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n${jpeg}\nendstream`,
      `<< /Length ${commands.length} >>\nstream\n${commands}endstream`
    ];
    let pdf = '%PDF-1.4\n%\xff\xff\xff\xff\n';
    let table = 'xref\n0 6\n0000000000 65535 f \n';
    objects.forEach((object,i)=>{
      table += String(pdf.length).padStart(10,'0')+' 00000 n \n';
      pdf += (i+1)+' 0 obj\n'+object+'\nendobj\n';
    });
    pdf += table+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF';
    return new Blob([Uint8Array.from(pdf,ch=>ch.charCodeAt(0))],{type:'application/pdf'});
  }

  function luggageTag(trip,id) {
    const bag = trip.bags?.find(b=>b.id===id);
    const target = bag || trip;
    const saved = target.tag || {};
    const format = d => new Date(d+'T12:00').toLocaleDateString('en-GB',
      {day:'numeric',month:'short',year:'numeric'}).toUpperCase();
    const days = dayCount(trip.start,trip.end);
    const dates = format(trip.start)+' – '+format(trip.end)+' · '+days+(days===1?' DAY':' DAYS');
    const hotel = [...new Set([trip.hotel,trip.address].filter(Boolean))].join(', ');
    sheet('Visačka na kufr',`<form id="tagForm">
      <canvas aria-label="Náhled visačky" id="tagPreview"></canvas>
      <small>${esc(bag?.name || trip.name)} · 85 × 55 mm · ${dates}</small>
      ${field('Cílová destinace','destination',saved.destination || trip.destination,'text','required')}
      <label>Hotel a adresa v cíli<textarea name="hotel" rows="2">${esc(saved.hotel ?? hotel)}</textarea></label>
      ${field('Jméno a příjmení','traveler',saved.traveler || bag?.owner,'text','required autocomplete="name"')}
      ${field('Telefon','phone',saved.phone,'tel','autocomplete="tel"')}
      ${field('E-mail','email',saved.email,'email','autocomplete="email"')}
      <label class="tag-option"><input type="checkbox" name="include">Uvést domácí adresu na visačce</label>
      <label hidden id="homeLabel">Domácí adresa včetně země<textarea rows="3" name="home" autocomplete="street-address">${esc(saved.home)}</textarea></label>
      <label class="tag-option"><input type="checkbox" name="remember" ${target.tag?'checked':''}>Zapamatovat údaje po stažení nebo tisku na tomto zařízení</label>
      <small>Údaje z visačky se nesdílejí se spoluautory seznamu. Domácí adresu na vytištěné visačce uvidí i ostatní.</small>
      ${field('Počet kopií na A4','copies',2,'number','min="1" max="8" required')}
      <small>Pro přesný rozměr nastavte při tisku měřítko 100 %.</small>
      <p role="status" class="danger"></p>
      <div class="modal-actions"><button class="primary" value="pdf">Stáhnout PDF</button><button value="print">Tisknout</button></div>
      ${button('bags','‹ Zpět na zavazadla',trip.id)}
    </form>`);
    const form = $('#tagForm');
    const canvas = $('#tagPreview');
    const f = form.elements;
    function preview() {
      $('#homeLabel').hidden = !f.include.checked;
      f.home.required = f.include.checked;
      const data = {dates,include:f.include.checked};
      for (const key of ['destination','hotel','traveler','phone','email','home']) data[key] = f[key].value.trim();
      const ok = drawTag(canvas,data);
      $('p',form).textContent = ok ? '' : 'Text se nevejde. Zkraťte údaj označený v náhledu.';
      return ok ? data : null;
    }
    form.oninput = preview;
    preview();
    form.onsubmit = event => {
      event.preventDefault();
      const data = preview();
      if (!data) return;
      for (const key of ['destination','traveler',...(data.include?['home']:[])]) {
        if (!data[key]) { f[key].value=''; f[key].reportValidity(); return; }
      }
      if (f.remember.checked) {
        target.tag = {traveler:data.traveler,phone:data.phone,email:data.email};
        if (data.home && (data.include || saved.home)) target.tag.home = data.home;
        if (data.destination !== trip.destination) target.tag.destination = data.destination;
        if (data.hotel !== hotel) target.tag.hotel = data.hotel;
      } else delete target.tag;
      save();
      const copies = Number(f.copies.value);
      if (event.submitter?.value === 'print') {
        $('#tagPrint')?.remove();
        const page = document.createElement('div');
        page.id = 'tagPrint';
        for (let i=0; i<copies; i++) {
          const copy = canvas.cloneNode();
          copy.removeAttribute('id');
          copy.getContext('2d').drawImage(canvas,0,0);
          page.append(copy);
        }
        document.body.append(page);
        window.addEventListener('afterprint',()=>page.remove(),{once:true});
        $('#sheet').addEventListener('close',()=>page.remove(),{once:true});
        window.print();
      } else {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(tagPDF(canvas,copies));
        link.download = 'Sbaleno-visacky.pdf';
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      }
    };
  }

  function bagList(trip) {
    ensureBags(trip);
    sheet('Zavazadla',(trip.bags.length ? '' : button('tag','Vytvořit visačku')) + trip.bags.map(b => {
      const items = trip.items.filter(i => i.bag === b.name);
      const delta = Math.round((b.limit-b.weight)*100)/100;
      return `<section><h3>${esc(b.name)}</h3><small>${esc(b.kind)} · ${esc(b.owner || 'Společné')}</small>
        <p>${b.weight} kg${b.limit ? ' / '+b.limit+' kg' : ''} ${esc(b.size)}</p>
        ${b.limit ? `<strong class="${delta < 0 ? 'danger' : ''}">${delta < 0 ? 'Přes limit o '+(-delta) : 'Zbývá '+delta} kg</strong>` : ''}
        <p>Sbaleno ${items.filter(i => i.done).length} z ${items.length}</p>
        ${button('bag-edit','Upravit a přiřadit položky',b.id)}
        ${button('tag','Vytvořit visačku',b.id,'tag-button')}</section>`;
    }).join('') + button('bag-add','＋ Přidat zavazadlo','','primary'));
  }
  function bagEdit(trip,id) {
    const bag = trip.bags.find(b => b.id === id);
    const owners = new Set([...Array.from({length:trip.adults || trip.people || 1},(_,i) => i ? 'Dospělý '+(i+1) : 'Já'),
      ...Array.from({length:trip.children || 0},(_,i) => 'Dítě '+(i+1)), ...trip.items.map(i => i.person)]);
    const weightAttrs = 'min="0" max="999" step="0.01"';
    sheet('Zavazadlo',`<form id="editBag">
      ${field('Název','title',bag?.name,'text','required maxlength="80"')}
      <label>Typ<select name="kind">${kinds.map(k => `<option ${bag?.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
      ${field('Majitel','owner',bag?.owner,'text','list="owners" placeholder="Společné"')}
      <datalist id="owners">${[...owners].filter(Boolean).map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      ${field('Limit v kg (0 bez limitu)','limit',bag?.limit || 0,'number',weightAttrs)}
      ${field('Zvážená hmotnost v kg','weight',bag?.weight || 0,'number',weightAttrs)}
      ${field('Rozměry','size',bag?.size,'text','placeholder="55 × 40 × 20 cm"')}
      <details><summary>Přiřadit položky</summary>
      ${trip.items.map(item => `<div class="check-row"><label><input type="checkbox" data-assign="${esc(item.id)}" ${bag && item.bag === bag.name ? 'checked' : ''}>
        <span>${esc(item.name)}<small>${esc(item.bag)}</small></span></label></div>`).join('')}</details>
      <p role="status"></p><button class="primary">Uložit</button>
      ${bag ? '<button type="button" class="danger">Odebrat zavazadlo</button>' : ''}</form>`);
    const form = $('#editBag');
    function finish() { save(); render(); bagList(trip); }
    if (bag) $('.danger',form).onclick = () => {
      if (!confirm('Odebrat zavazadlo a ponechat položky v seznamu?')) return;
      trip.items.forEach(i => { if (i.bag === bag.name) i.bag = ''; });
      trip.bags = trip.bags.filter(b => b !== bag);
      finish();
    };
    form.onsubmit = e => {
      e.preventDefault();
      const f = form.elements;
      const name = f.title.value.trim();
      if (!name || trip.bags.some(b => b !== bag && folded(b.name) === folded(name))) {
        $('p',form).textContent = 'Zvolte jedinečný název zavazadla.';
        return;
      }
      const fields = {name,kind:f.kind.value,owner:f.owner.value.trim(),limit:Number(f.limit.value),
        weight:Number(f.weight.value),size:f.size.value.trim()};
      const assignments = new Map($$('[data-assign]',form).map(el => [el.dataset.assign,el.checked]));
      for (const item of trip.items) {
        if (assignments.get(item.id)) item.bag = name;
        else if (bag && item.bag === bag.name) item.bag = '';
      }
      if (bag) Object.assign(bag,fields);
      else trip.bags.push({id:newId(),...fields});
      finish();
    };
  }

  const forecasts = new Map();
  async function forecast(city,date) {
    async function request(url,params) {
      const response = await fetch(url+'?'+new URLSearchParams(params),{signal:AbortSignal.timeout(12000)});
      if (!response.ok) throw Error();
      return response.json();
    }
    const geo = await request('https://geocoding-api.open-meteo.com/v1/search',
      {name:city,count:1,language:'cs',format:'json'});
    const place = geo.results?.[0];
    if (!place) return null;
    const {daily} = await request('https://api.open-meteo.com/v1/forecast',{
      latitude:place.latitude,longitude:place.longitude,timezone:'auto',start_date:date,end_date:date,
      daily:'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code'
    });
    const data = {place:[place.name,place.country].filter(Boolean).join(', '),
      max:daily.temperature_2m_max[0],min:daily.temperature_2m_min[0],
      rain:daily.precipitation_probability_max[0],code:daily.weather_code[0]};
    if (daily.time[0] !== date || !Number.isFinite(data.min) || !Number.isFinite(data.max)) throw Error();
    return data;
  }
  function suggestions(data) {
    const items = [];
    if (data.max >= 26) items.push(['Opalovací krém','Léky a zdraví'],['Pokrývka hlavy','Oblečení']);
    if (data.min <= 10) items.push(['Teplejší vrstva','Oblečení']);
    if (data.rain >= 45 || data.code >= 51) items.push(['Lehká nepromokavá bunda','Oblečení']);
    return items;
  }
  async function weather(trip,force=false) {
    const panel = $('#forecast');
    if (!panel || !trip?.destination || trip.sharedOnly) return;
    const city = trip.weatherCity || trip.destination.split(',')[0].trim();
    const privateLocation = [trip.hotel,trip.address].some(value =>
      value && folded(value.split(',')[0].trim()) === folded(city));
    const date = trip.start;
    const key = city+'|'+date;
    const today = dateISO(new Date());
    const report = (content) => {
      panel.innerHTML = `<h3>Počasí v den odjezdu</h3>${content}
        <small><a target="_blank" rel="noopener noreferrer" href="https://open-meteo.com/">Open-Meteo</a> ·
        ${button('city','Změnit město',trip.id)}</small>`;
    };
    if (date < today) { panel.hidden = true; return; }
    if (dayCount(today,date)>16) return report('<p>Předpověď bude dostupná nejdříve 15 dní před odjezdem.</p>');
    if (!city || (!trip.weatherCity && (privateLocation || /\d|@/.test(city)))) {
      return report('<p>Vyberte město pro předpověď.</p>');
    }
    report('<p>Načítám předpověď…</p>');
    try {
      if (force || (forecasts.get(key)?.until || 0) < Date.now()) {
        forecasts.set(key,{until:Date.now()+1800000,promise:forecast(city,date)});
      }
      const data = await forecasts.get(key).promise;
      if (!panel.isConnected) return;
      if (!data) return report('<p>Město se nepodařilo najít.</p>');
      const actions = suggestions(data).filter(([name]) => !trip.items.some(i => folded(i.name) === folded(name)));
      report(`<p>${esc(data.place)} · ${Math.round(data.min)} až ${Math.round(data.max)} °C</p>
        ${data.rain == null ? '' : `<small>Pravděpodobnost srážek ${data.rain} %</small>`}
        ${actions.map(([name],i) => button('suggestion','＋ '+name,String(i))).join('')}`);
      $$('[data-action="suggestion"]',panel).forEach((el,i) => {
        el.onclick = () => {
          const [name,category] = actions[i];
          if (trip.items.some(item => folded(item.name) === folded(name))) return;
          updateChecklist(trip,'add',{item:{name,category,quantity:1,id:newId(),done:false}},el);
        };
      });
    } catch {
      forecasts.delete(key);
      report('<p>Předpověď se nepodařilo načíst.</p>'+button('forecast','Zkusit znovu',trip.id));
    }
  }
  function action(key,trip,id) {
    switch (key) {
      case 'ticket': ticket(trip); break;
      case 'edit-flights': flightEditor(trip,{flights:trip.flights,bags:[]},true); break;
      case 'tag': luggageTag(trip,id); break;
      case 'bags': bagList(trip); break;
      case 'bag-add': bagEdit(trip); break;
      case 'bag-edit': bagEdit(trip,id); break;
      case 'forecast': weather(trip,true); break;
      case 'city': {
        const city = prompt('Město pro předpověď Open-Meteo',trip.weatherCity || trip.destination);
        if (city?.trim()) {
          trip.weatherCity = city.trim();
          save();
          weather(trip,true);
        }
        break;
      }
      default: return false;
    }
    return true;
  }
  return {action,weather,ensureBags,applyLimits,itinerary};
}
