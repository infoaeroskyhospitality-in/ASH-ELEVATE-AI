const { CATEGORIES } = require('../data/dishesSeed');
const { escapeHtml } = require('../security/auth');

function formatDishName(item, lang = 'en') {
  if (lang === 'hi') return item.name_hi || item.custom_name;
  if (lang === 'gu') return item.name_gu || item.custom_name;
  if (lang === 'en+hi') {
    return item.name_hi && item.name_hi !== item.custom_name
      ? `${item.custom_name} (${item.name_hi})`
      : item.custom_name;
  }
  return item.custom_name;
}

function groupByCategory(menuItems) {
  const groups = new Map();
  for (const cat of CATEGORIES) {
    groups.set(cat, []);
  }
  for (const item of menuItems) {
    const cat = groups.has(item.category) ? item.category : 'Others';
    groups.get(cat).push(item);
  }
  const result = [];
  for (const [category, items] of groups.entries()) {
    if (items.length) result.push({ category, items });
  }
  return result;
}

/**
 * PRD F5.2 & F5.3: Formatted WhatsApp text export (no rates exposed).
 */
function buildWhatsAppMenuText({ tenant, event, fn, menuItems, lang = 'en' }) {
  const groups = groupByCategory(menuItems);
  const headerTitle =
    lang === 'hi'
      ? `*${tenant.company_name} — मेन्यू*`
      : lang === 'gu'
      ? `*${tenant.company_name} — મેનુ*`
      : `*${tenant.company_name} — CURATED MENU*`;

  const lines = [
    headerTitle,
    `Event: ${event.title}`,
    `Function: ${fn.name}`,
    fn.function_date ? `Date: ${fn.function_date} (${fn.start_time || ''})` : null,
    event.venue || event.city ? `Venue: ${[event.venue, event.city].filter(Boolean).join(', ')}` : null,
    fn.guaranteed_guests ? `Guests: ${fn.guaranteed_guests}` : null,
    '-----------------------------------'
  ].filter(Boolean);

  for (const g of groups) {
    lines.push(`\n*${g.category.toUpperCase()}*`);
    for (const item of g.items) {
      const marker = item.is_veg ? '🟢' : '🔴';
      lines.push(`${marker} ${formatDishName(item, lang)}`);
    }
  }

  lines.push('\n-----------------------------------');
  lines.push(`Total Dishes: ${menuItems.length}`);
  return lines.join('\n');
}

/**
 * PRD F5.3: CSV export (Excel-compatible UTF-8 BOM).
 */
function buildMenuCsv({ event, fn, menuItems }) {
  const rows = [['Category', 'Dish (English)', 'Dish (Hindi)', 'Dish (Gujarati)', 'Veg/Non-Veg', 'Notes']];
  for (const item of menuItems) {
    rows.push([
      item.category,
      item.custom_name,
      item.name_hi || '',
      item.name_gu || '',
      item.is_veg ? 'Veg' : 'Non-Veg',
      item.portion_notes || ''
    ]);
  }
  const csvBody = rows
    .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\r\n');

  const metaHeader = `"Event","${escapeCsv(event.title)}"\r\n"Function","${escapeCsv(fn.name)}"\r\n"Date","${escapeCsv(fn.function_date || '')}"\r\n"Guests","${fn.guaranteed_guests || 0}"\r\n\r\n`;
  return '\uFEFF' + metaHeader + csvBody;
}

function escapeCsv(v) {
  return String(v ?? '').replace(/"/g, '""');
}

/**
 * PRD F5.3: Word (.doc) HTML document export.
 */
function buildMenuWordDoc({ tenant, event, fn, menuItems, lang = 'en' }) {
  const groups = groupByCategory(menuItems);
  const sectionsHtml = groups
    .map(
      (g) => `
      <h3 style="color:#0E3B2E;border-bottom:1px solid #C9A227;padding-bottom:4px;margin-top:16px;">${escapeHtml(g.category)}</h3>
      <ul style="margin:6px 0 12px 18px;font-family:Arial,sans-serif;font-size:11pt;">
        ${g.items
          .map(
            (i) =>
              `<li style="margin-bottom:4px;">${i.is_veg ? '[Veg]' : '[Non-Veg]'} ${escapeHtml(formatDishName(i, lang))}</li>`
          )
          .join('')}
      </ul>`
    )
    .join('');

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head><meta charset="utf-8"><title>${escapeHtml(event.title)} - Menu</title></head>
<body style="font-family:Georgia,serif;color:#1b1b1b;padding:24px;">
  <div style="text-align:center;border-bottom:2px solid #C9A227;padding-bottom:12px;">
    <h1 style="margin:0;color:#0E3B2E;">${escapeHtml(tenant.company_name)}</h1>
    <p style="margin:4px 0;color:#6b5c3e;">${escapeHtml(tenant.address || '')}</p>
  </div>
  <div style="margin:14px 0;font-family:Arial,sans-serif;font-size:10.5pt;">
    <strong>Event:</strong> ${escapeHtml(event.title)}<br/>
    <strong>Function:</strong> ${escapeHtml(fn.name)} &nbsp;|&nbsp;
    <strong>Date:</strong> ${escapeHtml(fn.function_date || 'TBD')} &nbsp;|&nbsp;
    <strong>Guests:</strong> ${Number(fn.guaranteed_guests || 0)}<br/>
    <strong>Venue:</strong> ${escapeHtml([event.venue, event.city].filter(Boolean).join(', ') || 'TBD')}
  </div>
  ${sectionsHtml}
</body>
</html>`;
}

module.exports = {
  formatDishName,
  groupByCategory,
  buildWhatsAppMenuText,
  buildMenuCsv,
  buildMenuWordDoc
};

