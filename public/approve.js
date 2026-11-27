(() => {
  'use strict';

  const I18N = {
    en: {
      guests: 'Guests',
      venue: 'Venue',
      tapHint: 'Tap any dish below to request removing it, or ask for another dish at the bottom.',
      remove: 'Remove',
      removed: 'Removed',
      askTitle: 'Ask for Another Dish',
      searchPh: 'Search dishes to add...',
      customPh: 'Or type a custom dish request...',
      addCustom: 'Add Request',
      noteLabel: 'Anything to tell us? (e.g. Less spicy, Jain counter)',
      submitBtn: 'Approve on WhatsApp',
      submittedTitle: 'Thank you! Your response has been sent.',
      submittedBody: 'The caterer has received your menu feedback. You can also send the confirmation on WhatsApp below.'
    },
    hi: {
      guests: 'मेहमान',
      venue: 'स्थान',
      tapHint: 'किसी भी डिश को हटाने के लिए उस पर टैप करें, या नीचे से नई डिश जोड़ने का अनुरोध करें।',
      remove: 'हटाएँ',
      removed: 'हटाया गया',
      askTitle: 'कोई और डिश जोड़ें',
      searchPh: 'डिश खोजें...',
      customPh: 'या अपनी पसंद की डिश लिखें...',
      addCustom: 'अनुरोध जोड़ें',
      noteLabel: 'कोई विशेष निर्देश? (जैसे कम तीखा, जैन भोजन)',
      submitBtn: 'WhatsApp पर मंज़ूर करें',
      submittedTitle: 'धन्यवाद! आपका उत्तर भेज दिया गया है।',
      submittedBody: 'कैटरर को आपका मेन्यू फीडबैक मिल गया है।'
    },
    gu: {
      guests: 'મહેમાનો',
      venue: 'સ્થળ',
      tapHint: 'કોઈપણ વાનગી દૂર કરવા માટે ટેપ કરો, અથવા નીચેથી નવી વાનગી ઉમેરવાની વિનંતી કરો.',
      remove: 'દૂર કરો',
      removed: 'દૂર કર્યું',
      askTitle: 'બીજી વાનગી ઉમેરો',
      searchPh: 'વાનગી શોધો...',
      customPh: 'અથવા કસ્ટમ વાનગી લખો...',
      addCustom: 'વિનંતી ઉમેરો',
      noteLabel: 'કોઈ ખાસ સૂચના? (દા.ત. ઓછું તીખું, જૈન)',
      submitBtn: 'WhatsApp પર મંજૂર કરો',
      submittedTitle: 'આભાર! તમારો પ્રતિસાદ મોકલાઈ ગયો છે.',
      submittedBody: 'કેટરરને તમારો મેનુ પ્રતિસાદ મળી ગયો છે.'
    }
  };

  const token = window.location.pathname.split('/').filter(Boolean).pop();
  const state = {
    lang: 'en',
    data: null,
    removedIds: new Set(),
    addedDishIds: new Set(),
    customRequests: [],
    note: '',
    search: '',
    submittedResult: null
  };

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function dishName(item) {
    if (state.lang === 'hi') return item.name_hi || item.custom_name || item.name_en;
    if (state.lang === 'gu') return item.name_gu || item.custom_name || item.name_en;
    return item.custom_name || item.name_en;
  }

  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lang = btn.dataset.lang;
      document.querySelectorAll('.lang-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.lang === state.lang));
      render();
    });
  });

  async function load() {
    const main = document.getElementById('cust-main');
    try {
      const res = await fetch(`/api/approve/${encodeURIComponent(token)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load menu.');
      state.data = data;
      document.getElementById('c-brand').textContent = data.caterer.company_name;
      render();
    } catch (err) {
      main.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
    }
  }

  function render() {
    const main = document.getElementById('cust-main');
    const d = state.data;
    if (!d) return;
    const t = I18N[state.lang] || I18N.en;

    if (state.submittedResult) {
      main.innerHTML = `
        <div class="card" style="text-align:center;padding:32px 20px;">
          <div class="badge-pill" style="margin-bottom:10px;">✓ Recorded</div>
          <h2>${esc(t.submittedTitle)}</h2>
          <p style="color:var(--muted);max-width:480px;margin:10px auto 18px;">${esc(t.submittedBody)}</p>
          <a href="${esc(state.submittedResult.whatsappUrl)}" target="_blank" rel="noopener" class="btn btn-wa">${esc(t.submitBtn)}</a>
        </div>
      `;
      return;
    }

    // Group menu items by category
    const groups = new Map();
    for (const m of d.menu_items) {
      if (!groups.has(m.category)) groups.set(m.category, []);
      groups.get(m.category).push(m);
    }

    const catalogMatches = state.search.trim()
      ? d.dish_catalog
          .filter((c) => {
            const q = state.search.toLowerCase();
            return (
              c.name_en.toLowerCase().includes(q) ||
              (c.name_hi || '').includes(state.search) ||
              (c.name_gu || '').includes(state.search)
            );
          })
          .slice(0, 12)
      : d.dish_catalog.slice(0, 8);

    main.innerHTML = `
      <div class="card card-hero" style="margin-bottom:16px;">
        <span class="badge-pill">${esc(d.function.menu_status.toUpperCase())}</span>
        <h1 style="margin-top:8px;font-size:1.5rem;">${esc(d.event.title)}</h1>
        <div style="margin-top:6px;opacity:0.9;font-size:0.92rem;">
          <strong>${esc(d.function.name)}</strong>
          ${d.function.function_date ? ` · ${esc(d.function.function_date)}` : ''}
          ${d.function.start_time ? ` (${esc(d.function.start_time)})` : ''}
        </div>
        <div style="margin-top:4px;opacity:0.85;font-size:0.86rem;">
          ${esc(t.venue)}: ${esc([d.event.venue, d.event.city].filter(Boolean).join(', ') || 'TBD')} ·
          ${esc(t.guests)}: ${Number(d.function.guaranteed_guests || 0)}
        </div>
      </div>

      <div class="alert alert-warn">${esc(t.tapHint)}</div>

      ${Array.from(groups.entries())
        .map(
          ([cat, items]) => `
          <div class="card" style="margin-bottom:12px;">
            <h3 style="margin-bottom:10px;color:var(--forest);">${esc(cat)} (${items.length})</h3>
            <div class="dish-grid">
              ${items
                .map((m) => {
                  const isRemoved = state.removedIds.has(m.id);
                  return `
                    <div class="cust-dish-card ${isRemoved ? 'is-removed' : ''}" data-toggle-item="${esc(m.id)}">
                      <div style="display:flex;gap:8px;align-items:center;">
                        <span class="diet-dot ${m.is_veg ? '' : 'nonveg'}"></span>
                        <span style="font-weight:600;font-size:0.9rem;">${esc(dishName(m))}</span>
                      </div>
                      <span class="chip ${isRemoved ? 'chip-changes_requested' : 'chip-draft'}">${esc(isRemoved ? t.removed : t.remove)}</span>
                    </div>`;
                })
                .join('')}
            </div>
          </div>`
        )
        .join('')}

      <div class="card" style="margin-bottom:16px;">
        <h3 style="margin-bottom:10px;">${esc(t.askTitle)}</h3>
        <input id="c-search" class="input" placeholder="${esc(t.searchPh)}" value="${esc(state.search)}" style="margin-bottom:10px;">
        <div class="dish-grid" style="margin-bottom:12px;">
          ${catalogMatches
            .map((c) => {
              const picked = state.addedDishIds.has(c.id);
              return `
                <div class="cust-dish-card" style="border-color:${picked ? 'var(--gold)' : 'var(--border)'};" data-add-dish="${esc(c.id)}">
                  <div style="display:flex;gap:8px;align-items:center;">
                    <span class="diet-dot ${c.is_veg ? '' : 'nonveg'}"></span>
                    <span style="font-size:0.86rem;font-weight:600;">${esc(dishName(c))}</span>
                  </div>
                  <span class="chip ${picked ? 'chip-approved' : 'chip-draft'}">${picked ? '✓ Added' : '+ Ask'}</span>
                </div>`;
            })
            .join('')}
        </div>

        <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
          <input id="c-custom-dish" class="input" style="flex:1 1 200px;" placeholder="${esc(t.customPh)}">
          <button type="button" class="btn btn-outline" id="c-add-custom">${esc(t.addCustom)}</button>
        </div>
        ${
          state.customRequests.length
            ? `<div class="pill-row">${state.customRequests
                .map((r, idx) => `<span class="badge-pill">${esc(r)} <button type="button" data-rm-custom="${idx}" style="border:none;background:none;cursor:pointer;font-weight:700;">×</button></span>`)
                .join('')}</div>`
            : ''
        }

        <div class="field" style="margin-top:12px;">
          <label for="c-note">${esc(t.noteLabel)}</label>
          <textarea id="c-note" class="textarea" rows="3" maxlength="600">${esc(state.note)}</textarea>
        </div>

        <button type="button" class="btn btn-wa btn-block" id="c-submit-btn">${esc(t.submitBtn)}</button>
      </div>
    `;

    main.querySelectorAll('[data-toggle-item]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.dataset.toggleItem;
        if (state.removedIds.has(id)) state.removedIds.delete(id);
        else state.removedIds.add(id);
        render();
      });
    });

    document.getElementById('c-search').addEventListener('input', (e) => {
      state.search = e.target.value;
      render();
      const inp = document.getElementById('c-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });

    main.querySelectorAll('[data-add-dish]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.dataset.addDish;
        if (state.addedDishIds.has(id)) state.addedDishIds.delete(id);
        else state.addedDishIds.add(id);
        render();
      });
    });

    document.getElementById('c-add-custom').addEventListener('click', () => {
      const val = document.getElementById('c-custom-dish').value.trim();
      if (!val) return;
      state.customRequests.push(val);
      render();
    });

    main.querySelectorAll('[data-rm-custom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.customRequests.splice(Number(btn.dataset.rmCustom), 1);
        render();
      });
    });

    document.getElementById('c-note').addEventListener('input', (e) => {
      state.note = e.target.value;
    });

    document.getElementById('c-submit-btn').addEventListener('click', async () => {
      const btn = document.getElementById('c-submit-btn');
      btn.disabled = true;
      try {
        const res = await fetch(`/api/approve/${encodeURIComponent(token)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            removed_item_ids: Array.from(state.removedIds),
            added_dish_ids: Array.from(state.addedDishIds),
            custom_requests: state.customRequests,
            customer_note: state.note,
            language: state.lang
          })
        });
        const result = await res.json();
        if (!res.ok) throw new Error(result.error || 'Submission failed.');
        state.submittedResult = result;
        window.open(result.whatsappUrl, '_blank', 'noopener,noreferrer');
        render();
      } catch (err) {
        alert(err.message);
        btn.disabled = false;
      }
    });
  }

  load();
})();

