const fs = require('fs');
const path = require('path');
const { DISHES_SEED, PACKAGES_SEED } = require('../src/data/dishesSeed');

const DEFAULT_TENANT_ID = '00000000-0000-4000-8000-000000000001';

function sqlStr(val) {
  return `'${String(val ?? '').replace(/'/g, "''")}'`;
}

const lines = [
  '-- Catering Desk Seed SQL for Supabase (AeroSky Hospitality tenant + 134 Dishes + 4 Packages)',
  '-- Safe to run repeatedly (ON CONFLICT DO NOTHING). Zero plain-text PINs stored.',
  '',
  `INSERT INTO public.tenants (id, company_name, tagline, address, reply_mobile, state, sac_code)`,
  `VALUES (${sqlStr(DEFAULT_TENANT_ID)}, 'AeroSky Hospitality', 'Photo kheencho. Menu taiyaar. Baaki apne aap.', 'New Delhi • Delhi NCR • Rajasthan', '9811339509', 'Delhi', '996334')`,
  `ON CONFLICT (id) DO NOTHING;`,
  ''
];

for (const d of DISHES_SEED) {
  lines.push(
    `INSERT INTO public.dishes (id, tenant_id, name_en, name_hi, name_gu, category, is_veg, base_portion_cost, recipe_json, is_active) VALUES (${sqlStr(d.id)}, NULL, ${sqlStr(d.name_en)}, ${sqlStr(d.name_hi)}, ${sqlStr(d.name_gu)}, ${sqlStr(d.category)}, ${d.is_veg}, ${d.base_portion_cost}, ${sqlStr(JSON.stringify(d.recipe_json))}::jsonb, true) ON CONFLICT (id) DO NOTHING;`
  );
}

lines.push('');

for (const p of PACKAGES_SEED) {
  lines.push(
    `INSERT INTO public.packages (id, tenant_id, name, description, plate_rate, dish_ids, is_active) VALUES (${sqlStr(p.id)}, ${sqlStr(DEFAULT_TENANT_ID)}, ${sqlStr(p.name)}, ${sqlStr(p.description)}, ${p.plate_rate}, ${sqlStr(JSON.stringify(p.dish_ids))}::jsonb, true) ON CONFLICT (id) DO NOTHING;`
  );
}

const outPath = path.join(__dirname, '..', 'supabase', 'seed.sql');
fs.writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
console.log(`Generated ${outPath} with ${DISHES_SEED.length} dishes and ${PACKAGES_SEED.length} packages.`);

