/**
 * Default Kitchen Cooks, Store Pantry Items, and Utensils Master Seed
 * Used for AeroSky tenant bootstrap in Supabase & local-dev.
 */

const COOKS_SEED = [
  { id: '30000000-0000-4000-8000-000000000001', name: 'Ustad Salim Khan', phone: '9811001101', speciality: 'Tandoor & Non-Veg', pay_basis: 'per_day', default_rate: 3500 },
  { id: '30000000-0000-4000-8000-000000000002', name: 'Maharaj Ramesh Sharma', phone: '9811001102', speciality: 'Paneer & Main Course', pay_basis: 'per_day', default_rate: 3200 },
  { id: '30000000-0000-4000-8000-000000000003', name: 'Chacha Harish Halwai', phone: '9811001103', speciality: 'Desserts & Mithai', pay_basis: 'per_day', default_rate: 3000 },
  { id: '30000000-0000-4000-8000-000000000004', name: 'Raju Chaat Wale', phone: '9811001104', speciality: 'Chaat & Starters', pay_basis: 'per_day', default_rate: 2500 },
  { id: '30000000-0000-4000-8000-000000000005', name: 'Iqbal Biryani Master', phone: '9811001105', speciality: 'Rice & Breads', pay_basis: 'per_day', default_rate: 2800 }
];

const STORE_ITEMS_SEED = [
  { id: '40000000-0000-4000-8000-000000000001', name: 'Aged basmati rice', name_hi: 'बासमती चावल', category: 'Grains & Dal', unit: 'kg', in_store_qty: 50, default_rate: 125 },
  { id: '40000000-0000-4000-8000-000000000002', name: 'Desi ghee', name_hi: 'देसी घी', category: 'Dairy & Oils', unit: 'kg', in_store_qty: 20, default_rate: 620 },
  { id: '40000000-0000-4000-8000-000000000003', name: 'Spices, oil/ghee & seasoning', name_hi: 'मसाले व तेल', category: 'Spices & Dry', unit: 'kg', in_store_qty: 35, default_rate: 220 },
  { id: '40000000-0000-4000-8000-000000000004', name: 'Whole wheat atta', name_hi: 'गेहूं आटा', category: 'Grains & Dal', unit: 'kg', in_store_qty: 40, default_rate: 42 },
  { id: '40000000-0000-4000-8000-000000000005', name: 'Maida & Amul butter', name_hi: 'मैदा व बटर', category: 'Dairy & Oils', unit: 'kg', in_store_qty: 10, default_rate: 140 },
  { id: '40000000-0000-4000-8000-000000000006', name: 'Toor dal & ghee tadka', name_hi: 'अरहर दाल', category: 'Grains & Dal', unit: 'kg', in_store_qty: 25, default_rate: 155 },
  { id: '40000000-0000-4000-8000-000000000007', name: 'Fresh paneer & butter', name_hi: 'ताज़ा पनीर', category: 'Dairy & Oils', unit: 'kg', in_store_qty: 0, default_rate: 360 }
];

const UTENSILS_SEED = [
  { id: '50000000-0000-4000-8000-000000000001', name: 'Heavy Brass Deg / Patila (Large)', category: 'Cooking Vessels', total_stock: 16 },
  { id: '50000000-0000-4000-8000-000000000002', name: 'Royal Gold Chafing Dish Set', category: 'Buffet Service', total_stock: 40 },
  { id: '50000000-0000-4000-8000-000000000003', name: 'Charcoal Tandoor Drum', category: 'Live Counters', total_stock: 6 },
  { id: '50000000-0000-4000-8000-000000000004', name: 'Porcelain Dinner Plates (Set of 100)', category: 'Crockery', total_stock: 25 },
  { id: '50000000-0000-4000-8000-000000000005', name: 'Chaat Counter Brass Thaal & Tawa', category: 'Live Counters', total_stock: 8 },
  { id: '50000000-0000-4000-8000-000000000006', name: 'Serving Spoons & Ladles Kit', category: 'Service Tools', total_stock: 15 }
];

// Category -> Cook Speciality mapping for 1-tap "Give by speciality" (PRD 5.7)
const CATEGORY_SPECIALITY_MAP = {
  'Welcome drinks': 'Chaat & Starters',
  'Soups': 'Paneer & Main Course',
  'Veg starters': 'Tandoor & Non-Veg',
  'Chaat counter': 'Chaat & Starters',
  'Salad and raita': 'Chaat & Starters',
  'Paneer and vegetables': 'Paneer & Main Course',
  'Non-veg main': 'Tandoor & Non-Veg',
  'Dal': 'Paneer & Main Course',
  'Rice and biryani': 'Rice & Breads',
  'Breads': 'Rice & Breads',
  'Desserts': 'Desserts & Mithai',
  'Tea/coffee/paan': 'Chaat & Starters',
  'Others': 'Paneer & Main Course'
};

module.exports = {
  COOKS_SEED,
  STORE_ITEMS_SEED,
  UTENSILS_SEED,
  CATEGORY_SPECIALITY_MAP
};

