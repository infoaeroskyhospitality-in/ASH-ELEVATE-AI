(() => {
  'use strict';

  function inr(n) {
    return '₹' + Number(n || 0).toLocaleString('en-IN');
  }

  /* ==========================================================================
   * 1. PER-FUNCTION SUB-TABS (Cooks, Grocery, Staff, Utensils, Cost, Money)
   * ======================================================================== */
  async function renderFunctionSubTab({ subTab, ev, fn, body, api, esc, state, openModal, closeModal, refreshAndReopen }) {
    const canEdit = state.permissions.events === 'full';
    const isMoneyRole = state.user.role === 'owner' || state.user.role === 'accounts';

    if (subTab === 'cooks' || subTab === 'grocery' || subTab === 'staff' || subTab === 'utensils') {
      const kData = await api(`/api/desk/functions/${fn.id}/kitchen`);
      if (subTab === 'cooks') {
        renderFnCooks(body, { ev, fn, kData, canEdit, api, esc, openModal, closeModal, refresh: () => renderFunctionSubTab({ subTab, ev, fn, body, api, esc, state, openModal, closeModal, refreshAndReopen }) });
      } else if (subTab === 'grocery') {
        renderFnGrocery(body, { ev, fn, kData, isMoneyRole, api, esc, openModal, refresh: () => renderFunctionSubTab({ subTab, ev, fn, body, api, esc, state, openModal, closeModal, refreshAndReopen }) });
      } else if (subTab === 'staff') {
        renderFnStaff(body, { ev, fn, kData, canEdit, isMoneyRole, api, esc, refresh: () => renderFunctionSubTab({ subTab, ev, fn, body, api, esc, state, openModal, closeModal, refreshAndReopen }) });
      } else {
        renderFnUtensils(body, { ev, fn, kData, api, esc, refresh: () => renderFunctionSubTab({ subTab, ev, fn, body, api, esc, state, openModal, closeModal, refreshAndReopen }) });
      }
      return;
    }

    if (subTab === 'cost') {
      if (!isMoneyRole) {
        body.innerHTML = `<div class="alert alert-error">Cost &amp; margin data is restricted to Owner and Accounts.</div>`;
        return;
      }
      const c = await api(`/api/desk/functions/${fn.id}/costing`);
      renderFnCost(body, { ev, fn, c, api, esc, refresh: () => renderFunctionSubTab({ subTab, ev, fn, body, api, esc, state, openModal, closeModal, refreshAndReopen }), refreshAndReopen });
      return;
    }

    if (subTab === 'money') {
      if (!isMoneyRole) {
        body.innerHTML = `<div class="alert alert-error">Billing &amp; receipts are restricted to Owner and Accounts.</div>`;
        return;
      }
      const acct = await api('/api/desk/accounts/summary');
      renderFnMoney(body, { ev, fn, acct, api, esc, openModal, closeModal, refresh: () => renderFunctionSubTab({ subTab, ev, fn, body, api, esc, state, openModal, closeModal, refreshAndReopen }) });
    }
  }

  function renderFnCooks(body, { fn, kData, canEdit, api, esc, openModal, closeModal, refresh }) {
    const clashes = (kData.clashes || []).filter((c) => c.type === 'cook');
    body.innerHTML = `
      ${
        clashes.length
          ? `<div class="alert alert-error"><strong>Cook Clash Warning:</strong> ${clashes
              .map((c) => `${esc(c.name)} is booked on ${c.functions.length} overlapping functions on ${esc(c.date)}`)
              .join(' | ')}</div>`
          : ''
      }
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <h3>Cooks Assignment (${(kData.cookAssignments || []).length} dishes)</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${canEdit ? `<button type="button" class="btn btn-primary btn-sm" id="ck-auto-btn">Give by Speciality (1-Tap)</button>` : ''}
            ${canEdit ? `<button type="button" class="btn btn-outline btn-sm" id="ck-manual-btn">+ Assign Dish</button>` : ''}
            <button type="button" class="btn btn-wa btn-sm" id="ck-wa-all">Send Cook Sheet (WhatsApp)</button>
            <button type="button" class="btn btn-outline btn-sm" id="ck-print">Print Cook Sheet</button>
          </div>
        </div>

        <div class="table-scroll">
          <table class="desk-table">
            <thead>
              <tr><th>Dish</th><th>Cook</th><th>Portions</th><th>With Material</th><th></th></tr>
            </thead>
            <tbody>
              ${
                (kData.cookAssignments || []).length
                  ? kData.cookAssignments
                      .map(
                        (a) => `<tr>
                          <td><strong>${esc(a.dish_name)}</strong></td>
                          <td>${esc(a.cook_name)}</td>
                          <td>${a.portions}</td>
                          <td>${a.with_material ? '<span class="chip chip-sent">Yes</span>' : 'No'}</td>
                          <td style="text-align:right;">
                            <button type="button" class="btn btn-outline btn-sm" data-wa-cook="${esc(a.cook_id)}">WA</button>
                            ${canEdit ? `<button type="button" class="btn btn-outline btn-sm" data-del-assign="${esc(a.id)}">×</button>` : ''}
                          </td>
                        </tr>`
                      )
                      .join('')
                  : `<tr><td colspan="5" style="color:var(--muted);">No cooks assigned yet. Tap <strong>Give by Speciality</strong> to auto-assign every dish.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    if (document.getElementById('ck-auto-btn')) {
      document.getElementById('ck-auto-btn').addEventListener('click', async () => {
        await api(`/api/desk/functions/${fn.id}/cooks/assign-by-speciality`, { method: 'POST' });
        await refresh();
      });
    }

    if (document.getElementById('ck-manual-btn')) {
      document.getElementById('ck-manual-btn').addEventListener('click', () => {
        openModal(
          'Assign Dish to Cook',
          `<form id="ck-assign-form">
            <div class="field"><label>Cook</label><select id="ca-cook" class="select">${kData.cooks.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.speciality)})</option>`).join('')}</select></div>
            <div class="field"><label>Dish Name *</label><input id="ca-dish" class="input" required value="${esc(fn.menu_items?.[0]?.custom_name || '')}"></div>
            <div class="grid-2">
              <div class="field"><label>Portions</label><input id="ca-portions" type="number" class="input" value="${Number(fn.guaranteed_guests || 100)}"></div>
              <div class="field"><label>With Material?</label><select id="ca-mat" class="select"><option value="false">No (Caterer buys grocery)</option><option value="true">Yes (Cook supplies raw material)</option></select></div>
            </div>
            <button type="submit" class="btn btn-primary btn-block">Assign Cook</button>
          </form>`
        );
        document.getElementById('ck-assign-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          await api(`/api/desk/functions/${fn.id}/cooks/assign`, {
            method: 'POST',
            body: {
              cook_id: document.getElementById('ca-cook').value,
              dish_name: document.getElementById('ca-dish').value.trim(),
              portions: Number(document.getElementById('ca-portions').value || 100),
              with_material: document.getElementById('ca-mat').value === 'true'
            }
          });
          closeModal();
          await refresh();
        });
      });
    }

    document.getElementById('ck-wa-all').addEventListener('click', async () => {
      const res = await api(`/api/desk/functions/${fn.id}/cook-sheet`);
      window.open(res.whatsappUrl, '_blank', 'noopener');
    });

    document.getElementById('ck-print').addEventListener('click', () => window.print());

    body.querySelectorAll('[data-wa-cook]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await api(`/api/desk/functions/${fn.id}/cook-sheet?cookId=${encodeURIComponent(btn.dataset.waCook)}`);
        window.open(res.whatsappUrl, '_blank', 'noopener');
      });
    });

    body.querySelectorAll('[data-del-assign]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/desk/cook-assignments/${btn.dataset.delAssign}`, { method: 'DELETE' });
        await refresh();
      });
    });
  }

  function renderFnGrocery(body, { fn, kData, isMoneyRole, api, esc, openModal, refresh }) {
    const items = kData.groceryOrders || [];
    body.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <div>
            <h3>Grocery List (+5% Buffer)</h3>
            <div style="font-size:0.8rem;color:var(--muted);">Auto-calculated from ${fn.guaranteed_guests || 0} guests, variety overlap, and store stock.</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" id="gr-gen-btn">Calculate / Refresh Grocery</button>
            <button type="button" class="btn btn-wa btn-sm" id="gr-wa-btn">Send Supplier WhatsApp</button>
            <a class="btn btn-outline btn-sm" href="/api/desk/grocery/export?format=csv&functionIds=${esc(fn.id)}">Excel / CSV</a>
          </div>
        </div>

        <div class="table-scroll">
          <table class="desk-table">
            <thead>
              <tr><th>Ingredient</th><th>Need</th><th>In Store</th><th>Buy</th>${isMoneyRole ? '<th>Amount</th>' : ''}<th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              ${
                items.length
                  ? items
                      .map(
                        (g) => `<tr>
                          <td>
                            <strong style="cursor:pointer;text-decoration:underline;" data-gr-breakdown="${esc(g.id)}">${esc(g.item_name)}</strong>
                            <div style="font-size:0.74rem;color:var(--muted);">${esc([g.name_hi, g.category].filter(Boolean).join(' · '))}</div>
                          </td>
                          <td>${g.needed_qty} ${esc(g.unit)}</td>
                          <td>${g.in_store_qty} ${esc(g.unit)}</td>
                          <td><strong>${g.buy_qty} ${esc(g.unit)}</strong></td>
                          ${isMoneyRole ? `<td>${inr(g.amount)}</td>` : ''}
                          <td><span class="chip ${g.status === 'ordered' || g.status === 'billed' ? 'chip-approved' : g.status === 'issued' ? 'chip-confirmed' : 'chip-sent'}">${esc(g.status)}</span></td>
                          <td>
                            <button type="button" class="btn btn-outline btn-sm" data-gr-status="${esc(g.id)}" data-next="ordered">Ordered</button>
                            <button type="button" class="btn btn-outline btn-sm" data-gr-issue="${esc(g.id)}">Issue Store</button>
                          </td>
                        </tr>`
                      )
                      .join('')
                  : `<tr><td colspan="7" style="color:var(--muted);">Click <strong>Calculate / Refresh Grocery</strong> to generate quantities from the menu.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('gr-gen-btn').addEventListener('click', async () => {
      await api(`/api/desk/functions/${fn.id}/grocery/generate`, { method: 'POST' });
      await refresh();
    });

    document.getElementById('gr-wa-btn').addEventListener('click', async () => {
      const res = await api(`/api/desk/grocery/export?functionIds=${encodeURIComponent(fn.id)}`);
      window.open(res.whatsappUrl, '_blank', 'noopener');
    });

    body.querySelectorAll('[data-gr-breakdown]').forEach((el) => {
      el.addEventListener('click', () => {
        const g = items.find((x) => x.id === el.dataset.grBreakdown);
        if (!g) return;
        openModal(
          `Dish Breakdown · ${g.item_name}`,
          (g.breakdown_json || [])
            .map((b) => `<div class="dish-tile" style="margin-bottom:6px;"><span>${esc(b.dish)}</span><strong>${b.qty} ${esc(b.unit)}</strong></div>`)
            .join('') || '<p>No breakdown available.</p>'
        );
      });
    });

    body.querySelectorAll('[data-gr-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/desk/grocery/${btn.dataset.grStatus}`, { method: 'PATCH', body: { status: btn.dataset.next } });
        await refresh();
      });
    });

    body.querySelectorAll('[data-gr-issue]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/desk/grocery/${btn.dataset.grIssue}`, { method: 'PATCH', body: { status: 'issued', issueFromStore: true } });
        await refresh();
      });
    });
  }

  function renderFnStaff(body, { fn, kData, canEdit, isMoneyRole, api, esc, refresh }) {
    const rows = kData.staffBookings || [];
    body.innerHTML = `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <h3>Floor &amp; Kitchen Staff</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${canEdit ? `<button type="button" class="btn btn-primary btn-sm" id="st-suggest-btn">Suggest for ${fn.guaranteed_guests || 100} Guests</button>` : ''}
            <button type="button" class="btn btn-outline btn-sm" id="st-print-btn">Print Staff List</button>
          </div>
        </div>

        <div class="table-scroll">
          <table class="desk-table">
            <thead>
              <tr><th>Role</th><th>Supplier</th><th>Time</th><th>Booked</th><th>Came</th>${isMoneyRole ? '<th>Pay</th>' : ''}<th></th></tr>
            </thead>
            <tbody>
              ${
                rows.length
                  ? rows
                      .map(
                        (s) => `<tr>
                          <td><strong>${esc(s.role_name)}</strong></td>
                          <td>${esc(s.supplier_agency || 'In-house')}</td>
                          <td>${esc(s.reporting_time)}</td>
                          <td>${s.booked_count}</td>
                          <td><input type="number" class="input" style="width:72px;padding:4px 8px;" value="${s.came_count}" data-came-input="${esc(s.id)}"></td>
                          ${isMoneyRole ? `<td>${inr(s.total_pay)}</td>` : ''}
                          <td>${canEdit ? `<button type="button" class="btn btn-outline btn-sm" data-save-staff="${esc(s.id)}">Save</button>` : ''}</td>
                        </tr>`
                      )
                      .join('')
                  : `<tr><td colspan="7" style="color:var(--muted);">Click <strong>Suggest for N Guests</strong> to auto-fill waiters, captains, helpers, and washers.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    if (document.getElementById('st-suggest-btn')) {
      document.getElementById('st-suggest-btn').addEventListener('click', async () => {
        await api(`/api/desk/functions/${fn.id}/staff/suggest`, { method: 'POST' });
        await refresh();
      });
    }
    document.getElementById('st-print-btn').addEventListener('click', () => window.print());

    body.querySelectorAll('[data-save-staff]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const s = rows.find((x) => x.id === btn.dataset.saveStaff);
        const cameVal = Number(body.querySelector(`[data-came-input="${s.id}"]`).value || 0);
        await api(`/api/desk/staff-bookings/${s.id}`, {
          method: 'PATCH',
          body: { ...s, came_count: cameVal }
        });
        await refresh();
      });
    });
  }

  function renderFnUtensils(body, { fn, kData, api, esc, refresh }) {
    const clashes = (kData.clashes || []).filter((c) => c.type === 'utensil');
    body.innerHTML = `
      ${
        clashes.length
          ? `<div class="alert alert-error"><strong>Utensil Clash Warning:</strong> ${clashes
              .map((c) => `${esc(c.name)} (${c.totalSent} sent across ${c.functions.length} functions on ${esc(c.date)})`)
              .join(' | ')}</div>`
          : ''
      }
      <div class="card">
        <h3>Utensils Tracking (Sent vs Returned)</h3>
        <form id="ut-add-form" class="grid-4" style="margin:12px 0;align-items:end;">
          <div class="field" style="margin:0;"><label>Item</label>
            <select id="ut-name" class="select">${kData.utensils.map((u) => `<option value="${esc(u.name)}" data-uid="${esc(u.id)}">${esc(u.name)} (Stock: ${u.total_stock})</option>`).join('')}</select>
          </div>
          <div class="field" style="margin:0;"><label>Sent Qty</label><input id="ut-sent" type="number" class="input" value="10"></div>
          <div class="field" style="margin:0;"><label>Returned Qty</label><input id="ut-ret" type="number" class="input" value="0"></div>
          <button type="submit" class="btn btn-primary btn-sm">Add / Issue Utensils</button>
        </form>

        <div class="table-scroll">
          <table class="desk-table">
            <thead><tr><th>Utensil</th><th>Sent</th><th>Returned</th><th>Pending</th><th></th></tr></thead>
            <tbody>
              ${
                (kData.utensilMovements || []).length
                  ? kData.utensilMovements
                      .map(
                        (m) => `<tr>
                          <td><strong>${esc(m.item_name)}</strong></td>
                          <td>${m.sent_qty}</td>
                          <td><input type="number" class="input" style="width:76px;padding:4px 8px;" value="${m.returned_qty}" data-ut-ret="${esc(m.id)}"></td>
                          <td>${Math.max(0, m.sent_qty - m.returned_qty)}</td>
                          <td><button type="button" class="btn btn-outline btn-sm" data-ut-save="${esc(m.id)}">Update Return</button></td>
                        </tr>`
                      )
                      .join('')
                  : `<tr><td colspan="5" style="color:var(--muted);">No utensils issued for this function yet.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('ut-add-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const sel = document.getElementById('ut-name');
      await api(`/api/desk/functions/${fn.id}/utensils`, {
        method: 'POST',
        body: {
          utensil_id: sel.selectedOptions[0]?.dataset.uid || null,
          item_name: sel.value,
          sent_qty: Number(document.getElementById('ut-sent').value || 0),
          returned_qty: Number(document.getElementById('ut-ret').value || 0)
        }
      });
      await refresh();
    });

    body.querySelectorAll('[data-ut-save]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const m = kData.utensilMovements.find((x) => x.id === btn.dataset.utSave);
        const retVal = Number(body.querySelector(`[data-ut-ret="${m.id}"]`).value || 0);
        await api(`/api/desk/utensil-movements/${m.id}`, {
          method: 'PATCH',
          body: { function_id: fn.id, sent_qty: m.sent_qty, returned_qty: retVal }
        });
        await refresh();
      });
    });
  }

  function renderFnCost(body, { ev, fn, c, api, esc, refresh, refreshAndReopen }) {
    body.innerHTML = `
      <div class="grid-4" style="margin-bottom:14px;">
        <div class="card"><div class="stat-label">Cost / Plate</div><div class="stat-value">${inr(c.costPerPlate)}</div></div>
        <div class="card"><div class="stat-label">Current Plate Rate</div><div class="stat-value">${inr(c.plateRate)}</div></div>
        <div class="card"><div class="stat-label">Margin %</div><div class="stat-value">${c.marginPct}%</div></div>
        <div class="card"><div class="stat-label">Suggested Rate (${c.targetMarginPct}%)</div><div class="stat-value">${inr(c.suggestedRate)}</div></div>
      </div>

      <div class="card" style="margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <h3>Cost Breakdown (${c.guests} Guests)</h3>
          <button type="button" class="btn btn-gold btn-sm" id="cost-use-rate">Use Suggested Rate (${inr(c.suggestedRate)})</button>
        </div>

        <form id="cost-ov-form" class="grid-4" style="align-items:end;margin-bottom:14px;">
          <div class="field" style="margin:0;"><label>Gas / Water / Tissue (₹)</label><input id="ov-gas" type="number" class="input" value="${c.breakdown.overheads.gas_water_tissue_cost}"></div>
          <div class="field" style="margin:0;"><label>Other Overheads (₹)</label><input id="ov-other" type="number" class="input" value="${c.breakdown.overheads.other_cost}"></div>
          <div class="field" style="margin:0;"><label>Margin Wanted %</label><input id="ov-margin" type="number" class="input" value="${c.targetMarginPct}"></div>
          <button type="submit" class="btn btn-primary btn-sm">Recalculate Cost</button>
        </form>

        <table class="desk-table">
          <thead><tr><th>Cost Head</th><th>Total (₹)</th><th>Per Plate (₹)</th></tr></thead>
          <tbody>
            <tr><td>Food Cost (${(c.dishCostLines || []).length} dishes)</td><td>${inr(c.breakdown.food.total)}</td><td>${inr(c.breakdown.food.perPlate)}</td></tr>
            <tr><td>Cooks Cost</td><td>${inr(c.breakdown.cooks.total)}</td><td>${inr(c.breakdown.cooks.perPlate)}</td></tr>
            <tr><td>Staff Cost</td><td>${inr(c.breakdown.staff.total)}</td><td>${inr(c.breakdown.staff.perPlate)}</td></tr>
            <tr><td>Gas / Water / Tissue / Other</td><td>${inr(c.breakdown.overheads.total)}</td><td>${inr(c.breakdown.overheads.perPlate)}</td></tr>
            <tr><th>Total Function Cost</th><th>${inr(c.totalCost)}</th><th>${inr(c.costPerPlate)}</th></tr>
          </tbody>
        </table>
      </div>

      <div class="card">
        <h3 style="margin-bottom:10px;">Dish-by-Dish Costing</h3>
        <div class="table-scroll">
          <table class="desk-table">
            <thead><tr><th>Dish</th><th>Category</th><th>Per Plate</th><th>Total (${c.guests} pax)</th></tr></thead>
            <tbody>
              ${(c.dishCostLines || [])
                .map((d) => `<tr><td>${esc(d.name)}</td><td>${esc(d.category)}</td><td>${inr(d.perPlateCost)}</td><td>${inr(d.totalCost)}</td></tr>`)
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('cost-ov-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api(`/api/desk/functions/${fn.id}/costing`, {
        method: 'PUT',
        body: {
          gas_water_tissue_cost: Number(document.getElementById('ov-gas').value || 0),
          other_cost: Number(document.getElementById('ov-other').value || 0),
          target_margin_pct: Number(document.getElementById('ov-margin').value || 30)
        }
      });
      await refresh();
    });

    document.getElementById('cost-use-rate').addEventListener('click', async () => {
      await api(`/api/desk/functions/${fn.id}`, {
        method: 'PATCH',
        body: { plate_rate: c.suggestedRate }
      });
      await refreshAndReopen();
    });
  }

  function renderFnMoney(body, { ev, fn, acct, api, esc, openModal, closeModal, refresh }) {
    const evBills = (acct.bills || []).filter((b) => b.event_id === ev.id);
    const evLedger = (acct.ledger || []).filter((l) => l.event_id === ev.id);
    const report = (acct.eventReports || []).find((r) => r.eventId === ev.id) || { billedTotal: 0, received: 0, balanceToCollect: 0, profit: 0 };

    body.innerHTML = `
      <div class="grid-4" style="margin-bottom:14px;">
        <div class="card"><div class="stat-label">Estimated / Billed</div><div class="stat-value">${inr(report.billedTotal)}</div></div>
        <div class="card"><div class="stat-label">Received</div><div class="stat-value">${inr(report.received)}</div></div>
        <div class="card"><div class="stat-label">Balance to Collect</div><div class="stat-value">${inr(report.balanceToCollect)}</div></div>
        <div class="card"><div class="stat-label">Est. Event Profit</div><div class="stat-value">${inr(report.profit)}</div></div>
      </div>

      <div class="card" style="margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <h3>Bills &amp; Documents (GST SAC 996334)</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" data-new-bill="quotation">+ Quotation</button>
            <button type="button" class="btn btn-outline btn-sm" data-new-bill="booking_slip">+ Booking Slip</button>
            <button type="button" class="btn btn-primary btn-sm" data-new-bill="tax_invoice">+ GST Tax Invoice</button>
            <button type="button" class="btn btn-gold btn-sm" id="fn-receive-money">Receive Money</button>
          </div>
        </div>

        <div class="table-scroll">
          <table class="desk-table">
            <thead><tr><th>Bill No</th><th>Type</th><th>Plates × Rate</th><th>Services</th><th>CGST+SGST</th><th>Grand Total</th></tr></thead>
            <tbody>
              ${
                evBills.length
                  ? evBills
                      .map(
                        (b) => `<tr>
                          <td><strong>${esc(b.bill_no)}</strong></td>
                          <td>${esc(b.bill_type)}</td>
                          <td>${b.guest_count} × ${inr(b.plate_rate)}</td>
                          <td>${inr(b.services_total)}</td>
                          <td>${inr(Number(b.cgst_amount) + Number(b.sgst_amount))}</td>
                          <td><strong>${inr(b.grand_total)}</strong></td>
                        </tr>`
                      )
                      .join('')
                  : `<tr><td colspan="6" style="color:var(--muted);">No bills raised yet for this event.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h3 style="margin-bottom:10px;">Event Receipts &amp; Expenses</h3>
        <div class="table-scroll">
          <table class="desk-table">
            <thead><tr><th>Voucher</th><th>Date</th><th>Type</th><th>Mode</th><th>Purpose</th><th>Amount</th><th></th></tr></thead>
            <tbody>
              ${
                evLedger.length
                  ? evLedger
                      .map(
                        (l) => `<tr>
                          <td><strong>${esc(l.voucher_no)}</strong></td>
                          <td>${esc(l.entry_date)}</td>
                          <td>${esc(l.entry_type)}</td>
                          <td>${esc(l.payment_mode)}</td>
                          <td>${esc(l.purpose)}</td>
                          <td><strong>${inr(l.amount)}</strong></td>
                          <td>${!l.is_reversal ? `<button type="button" class="btn btn-outline btn-sm" data-rev-vch="${esc(l.id)}">Cancel / Reverse</button>` : '<span class="chip chip-draft">Reversal</span>'}</td>
                        </tr>`
                      )
                      .join('')
                  : `<tr><td colspan="7" style="color:var(--muted);">No receipts or payments posted yet.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    body.querySelectorAll('[data-new-bill]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api('/api/desk/accounts/bills', {
          method: 'POST',
          body: { event_id: ev.id, function_id: fn.id, bill_type: btn.dataset.newBill }
        });
        await refresh();
      });
    });

    document.getElementById('fn-receive-money').addEventListener('click', () => {
      showReceiveMoneyModal({ ev, fn, balance: report.balanceToCollect, api, esc, openModal, closeModal, refresh });
    });

    body.querySelectorAll('[data-rev-vch]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Create an append-only reversal entry to cancel this voucher?')) return;
        await api(`/api/desk/accounts/ledger/${btn.dataset.revVch}/reverse`, {
          method: 'POST',
          body: { reason: 'Cancelled by staff' }
        });
        await refresh();
      });
    });
  }

  function showReceiveMoneyModal({ ev, fn, balance, api, esc, openModal, closeModal, refresh }) {
    const half = Math.round((balance || 0) * 0.5);
    openModal(
      `Receive Money · ${ev?.title || 'Client'}`,
      `<form id="rec-money-form">
        <div style="display:flex;gap:8px;margin-bottom:10px;">
          <button type="button" class="btn btn-outline btn-sm" id="rm-50">50% (${inr(half)})</button>
          <button type="button" class="btn btn-outline btn-sm" id="rm-full">Full Balance (${inr(balance || 0)})</button>
        </div>
        <div class="grid-2">
          <div class="field"><label>Amount (₹) *</label><input id="rm-amt" type="number" class="input" required value="${half || 25000}"></div>
          <div class="field"><label>Date</label><input id="rm-date" type="date" class="input" value="${new Date().toISOString().slice(0, 10)}"></div>
          <div class="field"><label>Mode</label><select id="rm-mode" class="select"><option value="UPI">UPI</option><option value="Bank">Bank</option><option value="Cheque">Cheque</option><option value="Cash">Cash</option></select></div>
          <div class="field"><label>For</label><select id="rm-for" class="select"><option value="Advance">Advance</option><option value="Balance">Balance</option></select></div>
        </div>
        <div class="field"><label>Reference / UTR</label><input id="rm-ref" class="input" placeholder="UPI / Cheque / NEFT ref"></div>
        <button type="submit" class="btn btn-primary btn-block">Save Receipt &amp; Send WhatsApp</button>
      </form>`
    );

    document.getElementById('rm-50').addEventListener('click', () => {
      document.getElementById('rm-amt').value = half || 25000;
    });
    document.getElementById('rm-full').addEventListener('click', () => {
      document.getElementById('rm-amt').value = balance || 50000;
    });

    document.getElementById('rec-money-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await api('/api/desk/accounts/ledger', {
        method: 'POST',
        body: {
          event_id: ev?.id || null,
          function_id: fn?.id || null,
          entry_type: 'receipt',
          party_name: ev?.customer?.name || ev?.title || 'Client',
          amount: Number(document.getElementById('rm-amt').value || 0),
          entry_date: document.getElementById('rm-date').value,
          payment_mode: document.getElementById('rm-mode').value,
          purpose: document.getElementById('rm-for').value,
          reference_no: document.getElementById('rm-ref').value.trim()
        }
      });
      closeModal();
      if (res.whatsappUrl) window.open(res.whatsappUrl, '_blank', 'noopener');
      await refresh();
    });
  }

  /* ==========================================================================
   * 2. ACROSS-EVENTS KITCHEN HUB (PRD F11.1)
   * ======================================================================== */
  let kitchenSubTab = 'cooking';
  const tickedFnIds = new Set();

  function hasFocusedInput(container) {
    const active = document.activeElement;
    return Boolean(active && container.contains(active) && /^(INPUT|TEXTAREA|SELECT)$/i.test(active.tagName));
  }

  async function renderKitchenHub(container, deps, options = {}) {
    const { api, state } = deps;
    const cached = state.tabCache?.kitchen;

    if (cached && !options.force) {
      paintKitchenHub(container, cached, deps);
    } else {
      container.innerHTML = `<div class="card"><h2>Kitchen Operations Hub</h2><p style="color:var(--muted);margin-top:8px;">Loading kitchen schedules, grocery &amp; utensils...</p></div>`;
    }

    const fresh = await api('/api/desk/kitchen/overview');
    if (state.tabCache) state.tabCache.kitchen = fresh;
    if (state.activeTab !== 'kitchen') return;
    if (!cached || options.force || (!hasFocusedInput(container) && JSON.stringify(cached) !== JSON.stringify(fresh))) {
      paintKitchenHub(container, fresh, deps);
    }
  }

  function paintKitchenHub(container, data, deps) {
    const { api, esc, state, openModal, closeModal } = deps;
    const clashes = [...(data.clashes?.cookClashes || []), ...(data.clashes?.utensilClashes || [])];

    container.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
        <h2>Kitchen Operations Hub</h2>
        <div class="pill-row" style="margin:0;">
          ${['cooking', 'grocery', 'store', 'utensils']
            .map(
              (t) =>
                `<button type="button" class="filter-pill ${kitchenSubTab === t ? 'is-active' : ''}" data-kh-tab="${t}">${t.toUpperCase()}</button>`
            )
            .join('')}
        </div>
      </div>

      ${
        clashes.length
          ? `<div class="alert alert-error"><strong>Active Clashes (${clashes.length}):</strong> ${clashes
              .map((c) => `${esc(c.name)} on ${esc(c.date)} (${c.functions.length} functions)`)
              .join(' · ')}</div>`
          : ''
      }

      <div id="kh-body"></div>
    `;

    container.querySelectorAll('[data-kh-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        kitchenSubTab = b.dataset.khTab;
        paintKitchenHub(container, data, deps);
      });
    });

    const body = document.getElementById('kh-body');

    if (kitchenSubTab === 'cooking') {
      body.innerHTML = `
        <div class="card">
          <h3>Dishes Per Cook Across Events</h3>
          <div class="table-scroll" style="margin-top:10px;">
            <table class="desk-table">
              <thead><tr><th>Date</th><th>Event / Function</th><th>Cook</th><th>Dish</th><th>Portions</th></tr></thead>
              <tbody>
                ${
                  data.cookAssignments.length
                    ? data.cookAssignments
                        .map(
                          (a) => `<tr>
                            <td>${esc(a.fn_meta?.date || 'TBD')}</td>
                            <td>${esc(a.fn_meta?.eventTitle || '')} (${esc(a.fn_meta?.functionName || '')})</td>
                            <td><strong>${esc(a.cook_name)}</strong></td>
                            <td>${esc(a.dish_name)}</td>
                            <td>${a.portions}</td>
                          </tr>`
                        )
                        .join('')
                    : `<tr><td colspan="5" style="color:var(--muted);">No cook assignments scheduled yet.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>`;
      return;
    }

    if (kitchenSubTab === 'grocery') {
      const fns = data.functions || [];
      if (!tickedFnIds.size && fns.length) fns.forEach((f) => tickedFnIds.add(f.functionId));
      const combined = new Map();
      for (const g of data.groceryOrders || []) {
        if (tickedFnIds.size && !tickedFnIds.has(g.function_id)) continue;
        const key = `${g.item_name.toLowerCase()}|${g.unit}`;
        if (!combined.has(key)) combined.set(key, { ...g });
        else {
          const c = combined.get(key);
          c.needed_qty = Number((c.needed_qty + Number(g.needed_qty)).toFixed(2));
          c.buy_qty = Number((c.buy_qty + Number(g.buy_qty)).toFixed(2));
        }
      }
      const list = Array.from(combined.values());
      const idsParam = Array.from(tickedFnIds).join(',');

      body.innerHTML = `
        <div class="card" style="margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <h3>Combined Multi-Event Grocery</h3>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-wa btn-sm" id="kh-gr-wa">Send Combined Supplier WhatsApp</button>
              <a class="btn btn-outline btn-sm" href="/api/desk/grocery/export?format=csv&functionIds=${esc(idsParam)}">Export Combined Excel/CSV</a>
            </div>
          </div>
          <div class="pill-row">
            ${fns
              .map(
                (f) => `<label class="filter-pill ${tickedFnIds.has(f.functionId) ? 'is-active' : ''}" style="display:inline-flex;align-items:center;gap:6px;">
                  <input type="checkbox" data-tick-fn="${esc(f.functionId)}" ${tickedFnIds.has(f.functionId) ? 'checked' : ''}>
                  ${esc(f.eventTitle)} (${esc(f.functionName)})
                </label>`
              )
              .join('')}
          </div>
          <div class="table-scroll">
            <table class="desk-table">
              <thead><tr><th>Ingredient</th><th>Category</th><th>Total Need</th><th>To Buy</th></tr></thead>
              <tbody>
                ${
                  list.length
                    ? list.map((i) => `<tr><td><strong>${esc(i.item_name)}</strong></td><td>${esc(i.category)}</td><td>${i.needed_qty} ${esc(i.unit)}</td><td><strong>${i.buy_qty} ${esc(i.unit)}</strong></td></tr>`).join('')
                    : `<tr><td colspan="4" style="color:var(--muted);">No grocery orders generated for ticked functions yet.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>`;

      body.querySelectorAll('[data-tick-fn]').forEach((chk) => {
        chk.addEventListener('change', () => {
          if (chk.checked) tickedFnIds.add(chk.dataset.tickFn);
          else tickedFnIds.delete(chk.dataset.tickFn);
          paintKitchenHub(container, data, deps);
        });
      });

      document.getElementById('kh-gr-wa').addEventListener('click', async () => {
        const res = await api(`/api/desk/grocery/export?functionIds=${encodeURIComponent(idsParam)}`);
        window.open(res.whatsappUrl, '_blank', 'noopener');
      });
      return;
    }

    if (kitchenSubTab === 'store') {
      body.innerHTML = `
        <div class="card">
          <h3>Store Stock (Pantry Inventory)</h3>
          <form id="st-add-form" class="grid-4" style="margin:12px 0;align-items:end;">
            <div class="field" style="margin:0;"><label>Item Name *</label><input id="si-name" class="input" required placeholder="e.g. Desi ghee"></div>
            <div class="field" style="margin:0;"><label>Quantity In Store</label><input id="si-qty" type="number" step="0.5" class="input" value="10"></div>
            <div class="field" style="margin:0;"><label>Unit</label><input id="si-unit" class="input" value="kg"></div>
            <button type="submit" class="btn btn-primary btn-sm">Add / Update Stock</button>
          </form>
          <div class="table-scroll">
            <table class="desk-table">
              <thead><tr><th>Item</th><th>Hindi</th><th>Category</th><th>In Store</th></tr></thead>
              <tbody>
                ${data.storeItems.map((s) => `<tr><td><strong>${esc(s.name)}</strong></td><td>${esc(s.name_hi)}</td><td>${esc(s.category)}</td><td><strong>${s.in_store_qty} ${esc(s.unit)}</strong></td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`;

      document.getElementById('st-add-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        await api('/api/desk/store', {
          method: 'POST',
          body: {
            name: document.getElementById('si-name').value.trim(),
            in_store_qty: Number(document.getElementById('si-qty').value || 0),
            unit: document.getElementById('si-unit').value.trim()
          }
        });
        if (state.tabCache) state.tabCache.kitchen = null;
        renderKitchenHub(container, deps, { force: true });
      });
      return;
    }

    // Utensils master + active movements
    body.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <h3>Utensils Master Stock</h3>
          <table class="desk-table" style="margin-top:10px;">
            <thead><tr><th>Utensil</th><th>Category</th><th>Total Stock</th></tr></thead>
            <tbody>
              ${data.utensils.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.category)}</td><td><strong>${u.total_stock}</strong></td></tr>`).join('')}
            </tbody>
          </table>
        </div>
        <div class="card">
          <h3>Active Movements</h3>
          <table class="desk-table" style="margin-top:10px;">
            <thead><tr><th>Event</th><th>Item</th><th>Sent</th><th>Returned</th></tr></thead>
            <tbody>
              ${
                data.utensilMovements.length
                  ? data.utensilMovements
                      .map((m) => `<tr><td>${esc(m.fn_meta?.eventTitle || '')}</td><td>${esc(m.item_name)}</td><td>${m.sent_qty}</td><td>${m.returned_qty}</td></tr>`)
                      .join('')
                  : `<tr><td colspan="4" style="color:var(--muted);">No utensil movements recorded yet.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>`;
  }

  /* ==========================================================================
   * 3. ACCOUNTS & BOOKS HUB (PRD 5.9, F11.14, S28-S31, S45-S46)
   * ======================================================================== */
  let acctSubTab = 'daybook';

  async function renderAccountsHub(container, deps, options = {}) {
    const { api, state } = deps;
    if (state.user.role !== 'owner' && state.user.role !== 'accounts') {
      container.innerHTML = `<div class="alert alert-error">Accounts &amp; Books are restricted to Owner and Accounts roles.</div>`;
      return;
    }

    const cached = state.tabCache?.accounts;
    if (cached && !options.force) {
      paintAccountsHub(container, cached, deps);
    } else {
      container.innerHTML = `<div class="card"><h3>Accounts &amp; Books</h3><p style="color:var(--muted);margin-top:8px;">Loading Cash, Bank, Day Book &amp; GST registers...</p></div>`;
    }

    const fresh = await api('/api/desk/accounts/summary');
    if (state.tabCache) state.tabCache.accounts = fresh;
    if (state.activeTab !== 'accounts') return;
    if (!cached || options.force || (!hasFocusedInput(container) && JSON.stringify(cached) !== JSON.stringify(fresh))) {
      paintAccountsHub(container, fresh, deps);
    }
  }

  function paintAccountsHub(container, acct, deps) {
    const { api, esc, state, openModal, closeModal } = deps;
    const h = acct.header;

    container.innerHTML = `
      <div class="grid-4" style="margin-bottom:14px;">
        <div class="card"><div class="stat-label">Cash in Hand</div><div class="stat-value">${inr(h.cash)}</div></div>
        <div class="card"><div class="stat-label">Bank Balance</div><div class="stat-value">${inr(h.bank)}</div></div>
        <div class="card"><div class="stat-label">To Collect</div><div class="stat-value">${inr(h.toCollect)}</div></div>
        <div class="card"><div class="stat-label">To Pay</div><div class="stat-value">${inr(h.toPay)}</div></div>
      </div>

      <div class="card" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-sm" data-vch-type="receipt">+ Receive</button>
          <button type="button" class="btn btn-outline btn-sm" data-vch-type="payment">+ Pay Vendor</button>
          <button type="button" class="btn btn-outline btn-sm" data-vch-type="expense">+ Expense</button>
          <button type="button" class="btn btn-outline btn-sm" data-vch-type="transfer">+ Transfer</button>
          <button type="button" class="btn btn-outline btn-sm" id="acct-lock-btn">Lock Month</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <a class="btn btn-gold btn-sm" href="/api/desk/accounts/export?format=csv">Export Excel / CSV</a>
          <a class="btn btn-outline btn-sm" href="/api/desk/accounts/export?format=tally">Export Tally XML</a>
        </div>
      </div>

      <div class="pill-row">
        ${[
          ['daybook', 'Day Book'],
          ['profit', 'Event Profit'],
          ['books', 'Books, GST & Balance Sheet']
        ]
          .map(
            ([id, label]) =>
              `<button type="button" class="filter-pill ${acctSubTab === id ? 'is-active' : ''}" data-acct-tab="${id}">${label}</button>`
          )
          .join('')}
      </div>

      <div id="acct-body"></div>
    `;

    container.querySelectorAll('[data-acct-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        acctSubTab = b.dataset.acctTab;
        paintAccountsHub(container, acct, deps);
      });
    });

    container.querySelectorAll('[data-vch-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.vchType;
        openModal(
          `Post ${type.toUpperCase()} Voucher`,
          `<form id="acct-vch-form">
            <div class="grid-2">
              <div class="field"><label>Event (Optional)</label><select id="av-ev" class="select"><option value="">General / Business</option>${state.events.map((e) => `<option value="${esc(e.id)}">${esc(e.title)}</option>`).join('')}</select></div>
              <div class="field"><label>Party / Vendor / Description *</label><input id="av-party" class="input" required></div>
              <div class="field"><label>Amount (₹) *</label><input id="av-amt" type="number" class="input" required></div>
              <div class="field"><label>Date</label><input id="av-date" type="date" class="input" value="${new Date().toISOString().slice(0, 10)}"></div>
              <div class="field"><label>Mode</label><select id="av-mode" class="select"><option value="UPI">UPI</option><option value="Bank">Bank</option><option value="Cash">Cash</option><option value="Cheque">Cheque</option></select></div>
              <div class="field"><label>Purpose</label><input id="av-purpose" class="input" value="${type === 'receipt' ? 'Advance' : type === 'payment' ? 'Vendor Bill' : type === 'transfer' ? 'Cash to Bank' : 'General Expense'}"></div>
            </div>
            <button type="submit" class="btn btn-primary btn-block">Post Append-Only Voucher</button>
          </form>`
        );

        document.getElementById('acct-vch-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            const res = await api('/api/desk/accounts/ledger', {
              method: 'POST',
              body: {
                event_id: document.getElementById('av-ev').value || null,
                entry_type: type,
                party_name: document.getElementById('av-party').value.trim(),
                amount: Number(document.getElementById('av-amt').value || 0),
                entry_date: document.getElementById('av-date').value,
                payment_mode: document.getElementById('av-mode').value,
                purpose: document.getElementById('av-purpose').value.trim(),
                to_bucket: type === 'transfer' ? 'bank' : null
              }
            });
            closeModal();
            if (res.whatsappUrl) window.open(res.whatsappUrl, '_blank', 'noopener');
            if (state.tabCache) state.tabCache.accounts = null;
            renderAccountsHub(container, deps, { force: true });
          } catch (err) {
            alert(err.message);
          }
        });
      });
    });

    document.getElementById('acct-lock-btn').addEventListener('click', async () => {
      const ym = prompt('Enter month to lock (YYYY-MM):', new Date().toISOString().slice(0, 7));
      if (!ym) return;
      try {
        await api('/api/desk/accounts/period-lock', { method: 'POST', body: { period_ym: ym } });
        alert(`Period ${ym} locked.`);
        if (state.tabCache) state.tabCache.accounts = null;
        renderAccountsHub(container, deps, { force: true });
      } catch (err) {
        alert(err.message);
      }
    });

    const body = document.getElementById('acct-body');

    if (acctSubTab === 'daybook') {
      body.innerHTML = (acct.dayBook || []).length
        ? acct.dayBook
            .map(
              (day) => `
              <div class="card" style="margin-bottom:12px;">
                <h4 style="margin-bottom:8px;">${esc(day.date)}</h4>
                <table class="desk-table">
                  <thead><tr><th>Voucher</th><th>Type</th><th>Party</th><th>Mode</th><th>Purpose</th><th>Amount</th><th></th></tr></thead>
                  <tbody>
                    ${day.entries
                      .map(
                        (l) => `<tr>
                          <td><strong>${esc(l.voucher_no)}</strong></td>
                          <td>${esc(l.entry_type)}</td>
                          <td>${esc(l.party_name)}</td>
                          <td>${esc(l.payment_mode)}</td>
                          <td>${esc(l.purpose)}</td>
                          <td><strong>${inr(l.amount)}</strong></td>
                          <td>${!l.is_reversal ? `<button type="button" class="btn btn-outline btn-sm" data-rev="${esc(l.id)}">Reverse</button>` : '<span class="chip chip-draft">Reversal</span>'}</td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
            )
            .join('')
        : `<div class="card"><p style="color:var(--muted);">No ledger vouchers posted yet.</p></div>`;

      body.querySelectorAll('[data-rev]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Reverse this voucher with an append-only reversal entry?')) return;
          await api(`/api/desk/accounts/ledger/${btn.dataset.rev}/reverse`, { method: 'POST', body: {} });
          if (state.tabCache) state.tabCache.accounts = null;
          renderAccountsHub(container, deps, { force: true });
        });
      });
      return;
    }

    if (acctSubTab === 'profit') {
      body.innerHTML = `
        <div class="card">
          <h3>Event Profit Report</h3>
          <div class="table-scroll" style="margin-top:10px;">
            <table class="desk-table">
              <thead><tr><th>Ref</th><th>Event</th><th>Status</th><th>Billed / Est.</th><th>Received</th><th>Balance</th><th>Est. Cost</th><th>Profit</th></tr></thead>
              <tbody>
                ${(acct.eventReports || [])
                  .map(
                    (r) => `<tr>
                      <td>${esc(r.referenceCode)}</td>
                      <td><strong>${esc(r.title)}</strong></td>
                      <td><span class="chip chip-${esc(r.status)}">${esc(r.status)}</span></td>
                      <td>${inr(r.billedTotal)}</td>
                      <td>${inr(r.received)}</td>
                      <td>${inr(r.balanceToCollect)}</td>
                      <td>${inr(r.estimatedCost)}</td>
                      <td><strong>${inr(r.profit)}</strong></td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>`;
      return;
    }

    // Books, GST, Trial Balance, P&L, Balance Sheet
    const bs = acct.balanceSheet;
    const pl = acct.profitAndLoss;
    body.innerHTML = `
      <div class="grid-2" style="margin-bottom:14px;">
        <div class="card">
          <h3>Profit &amp; Loss Statement</h3>
          <table class="desk-table" style="margin-top:10px;">
            <tbody>
              <tr><td>Recognized Revenue</td><td><strong>${inr(pl.revenue)}</strong></td></tr>
              <tr><td>Vendor &amp; Cook Payments</td><td>${inr(pl.paymentsAndVendors)}</td></tr>
              <tr><td>Direct Expenses</td><td>${inr(pl.expenses)}</td></tr>
              <tr><th>Net Profit</th><th>${inr(pl.netProfit)}</th></tr>
            </tbody>
          </table>
        </div>

        <div class="card">
          <h3>GST Register (SAC ${esc(acct.gstRegister.sacCode)})</h3>
          <table class="desk-table" style="margin-top:10px;">
            <tbody>
              <tr><td>Output CGST</td><td>${inr(acct.gstRegister.cgstTotal)}</td></tr>
              <tr><td>Output SGST</td><td>${inr(acct.gstRegister.sgstTotal)}</td></tr>
              <tr><th>Total GST Output</th><th>${inr(acct.gstRegister.gstTotal)}</th></tr>
              <tr><td>Locked Periods</td><td>${(acct.periodLocks || []).map((p) => esc(p.period_ym)).join(', ') || 'None'}</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <h3>Balance Sheet</h3>
          <table class="desk-table" style="margin-top:10px;">
            <thead><tr><th>Assets</th><th>Amount</th></tr></thead>
            <tbody>
              <tr><td>Cash in Hand</td><td>${inr(bs.assets.cashInHand)}</td></tr>
              <tr><td>Bank Balance</td><td>${inr(bs.assets.bankBalance)}</td></tr>
              <tr><td>Accounts Receivable (To Collect)</td><td>${inr(bs.assets.accountsReceivable)}</td></tr>
              <tr><th>Total Assets</th><th>${inr(bs.assets.totalAssets)}</th></tr>
              <tr><td>Accounts Payable (To Pay)</td><td>${inr(bs.liabilitiesAndEquity.accountsPayable)}</td></tr>
              <tr><td>GST Payable</td><td>${inr(bs.liabilitiesAndEquity.gstPayable)}</td></tr>
              <tr><td>Capital / Retained Earnings</td><td>${inr(bs.liabilitiesAndEquity.retainedEarnings)}</td></tr>
              <tr><th>Total Liabilities &amp; Equity</th><th>${inr(bs.liabilitiesAndEquity.totalLiabilitiesAndEquity)}</th></tr>
            </tbody>
          </table>
        </div>

        <div class="card">
          <h3>Trial Balance</h3>
          <table class="desk-table" style="margin-top:10px;">
            <thead><tr><th>Account</th><th>Debit</th><th>Credit</th></tr></thead>
            <tbody>
              ${(acct.trialBalance || []).map((t) => `<tr><td>${esc(t.account)}</td><td>${inr(t.debit)}</td><td>${inr(t.credit)}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  window.DeskOps = {
    renderFunctionSubTab,
    renderKitchenHub,
    renderAccountsHub,
    inr
  };
})();
