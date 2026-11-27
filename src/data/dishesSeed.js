/**
 * Catering Desk — 134-Dish Multilingual Library (EN / HI / GU) & Preset Packages
 * Categories match PRD F3.2; Packages match PRD F11.10.
 */

const CATEGORIES = [
  'Welcome drinks',
  'Soups',
  'Veg starters',
  'Chaat counter',
  'Salad and raita',
  'Paneer and vegetables',
  'Non-veg main',
  'Dal',
  'Rice and biryani',
  'Breads',
  'Desserts',
  'Tea/coffee/paan',
  'Others'
];

// Deterministic UUID helper for seed dishes (valid UUID v4-like format)
function dishUuid(idx) {
  const hex = String(idx).padStart(12, '0');
  return `10000000-0000-4000-8000-${hex}`;
}

function pkgUuid(idx) {
  const hex = String(idx).padStart(12, '0');
  return `20000000-0000-4000-8000-${hex}`;
}

// Compact [name_en, name_hi, name_gu, category, is_veg, base_portion_cost, mainIngredient, qtyPer100, unit, ingCost]
const RAW_DISHES = [
  // 1. Welcome drinks (10)
  ['Kesar Badam Thandai', 'केसर बादाम ठंडाई', 'કેસર બદામ ઠંડાઈ', 'Welcome drinks', true, 32, 'Full cream milk', 18, 'L', 1150],
  ['Fresh Watermelon Mint Cooler', 'तरबूज पुदीना कूलर', 'તરબૂચ ફુદીના કૂલર', 'Welcome drinks', true, 24, 'Watermelon', 25, 'kg', 950],
  ['Aam Panna Mint', 'आम पन्ना', 'કેરીનો બાફલો', 'Welcome drinks', true, 20, 'Raw mango', 10, 'kg', 800],
  ['Virgin Mojito', 'वर्जिन मोहितो', 'વર્જિન મોહિટો', 'Welcome drinks', true, 28, 'Mint & lemon soda', 20, 'L', 1200],
  ['Jaljeera Jeera Soda', 'जलजीरा सोडा', 'જલજીરા સોડા', 'Welcome drinks', true, 16, 'Roasted cumin & tamarind', 4, 'kg', 650],
  ['Rose Lassi Shot', 'गुलाब लस्सी शॉट', 'ગુલાબ લસ્સી શોટ', 'Welcome drinks', true, 26, 'Curd & gulkand', 16, 'kg', 1100],
  ['Pineapple Ginger Fizz', 'अनानास अदरक फिज़', 'પાઈનેપલ આદુ ફિઝ', 'Welcome drinks', true, 27, 'Pineapple juice', 18, 'L', 1180],
  ['Kokum Shikanji', 'कोकम शिकंजी', 'કોકમ શિકંજી', 'Welcome drinks', true, 22, 'Kokum extract', 4, 'L', 850],
  ['Blue Lagoon Mocktail', 'ब्लू लैगून मॉकटेल', 'બ્લુ લગૂન મોકટેલ', 'Welcome drinks', true, 30, 'Blue curacao & sprite', 20, 'L', 1350],
  ['Tender Coconut Water Station', 'ताज़ा नारियल पानी', 'તાજું નાળિયેર પાણી', 'Welcome drinks', true, 48, 'Green coconuts', 105, 'pcs', 4200],

  // 2. Soups (8)
  ['Roasted Tomato Basil Shorba', 'टमाटर तुलसी शोरबा', 'ટામેટા તુલસી શોરબા', 'Soups', true, 26, 'Red tomatoes', 14, 'kg', 980],
  ['Sweet Corn Veg Soup', 'स्वीट कॉर्न वेज सूप', 'સ્વીટ કોર્ન વેજ સૂપ', 'Soups', true, 24, 'American sweet corn', 8, 'kg', 950],
  ['Hot & Sour Veg Soup', 'हॉट एंड सॉर वेज सूप', 'હોટ એન્ડ સોર વેજ સૂપ', 'Soups', true, 25, 'Mixed veggies & soy', 9, 'kg', 1020],
  ['Palak Badam Shorba', 'पालक बादाम शोरबा', 'પાલક બદામ શોરબા', 'Soups', true, 30, 'Fresh spinach & almond', 10, 'kg', 1300],
  ['Manchow Soup with Crispy Noodles', 'मनचाऊ सूप', 'મનચાઉ સૂપ', 'Soups', true, 26, 'Cabbage & noodles', 9, 'kg', 1050],
  ['Lemon Coriander Soup', 'लेमन धनिया सूप', 'લેમન કોથમીર સૂપ', 'Soups', true, 22, 'Coriander & stock', 6, 'kg', 850],
  ['Mulligatawny Lentil Soup', 'मुल्लीगातानी सूप', 'મુલ્લીગાતાની સૂપ', 'Soups', true, 28, 'Yellow moong & apple', 7, 'kg', 1120],
  ['Chicken Clear Herbs Soup', 'चिकन क्लियर सूप', 'ચિકન ક્લિયર સૂપ', 'Soups', false, 38, 'Chicken bones & herbs', 8, 'kg', 1800],

  // 3. Veg starters (14)
  ['Paneer Tikka Shashlik', 'पनीर टिक्का शशलिक', 'પનીર ટિક્કા શાશલિક', 'Veg starters', true, 62, 'Malai paneer', 12, 'kg', 4200],
  ['Paneer Malai Tikka', 'पनीर मलाई टिक्का', 'પનીર મલાઈ ટિક્કા', 'Veg starters', true, 66, 'Paneer & cashew cream', 12, 'kg', 4500],
  ['Hara Bhara Kabab', 'हरा भरा कबाब', 'હરા ભરા કબાબ', 'Veg starters', true, 38, 'Spinach & green peas', 10, 'kg', 1850],
  ['Dahi Ke Kebab', 'दही के कबाब', 'દહીં ના કબાબ', 'Veg starters', true, 46, 'Hung curd & paneer', 10, 'kg', 2500],
  ['Crispy Chilli Potato', 'क्रिस्पी चिली पोटैटो', 'ક્રિસ્પી ચીલી પોટેટો', 'Veg starters', true, 32, 'Potatoes & honey chilli', 14, 'kg', 1350],
  ['Veg Spring Roll', 'वेज स्प्रिंग रोल', 'વેજ સ્પ્રિંગ રોલ', 'Veg starters', true, 35, 'Spring roll sheets & veg', 10, 'kg', 1600],
  ['Crispy Corn Salt & Pepper', 'क्रिस्पी कॉर्न', 'ક્રિસ્પી કોર્ન', 'Veg starters', true, 36, 'Sweet corn kernels', 9, 'kg', 1700],
  ['Chilli Paneer Dry', 'चिली पनीर ड्राई', 'ચીલી પનીર ડ્રાય', 'Veg starters', true, 58, 'Paneer & bell peppers', 11, 'kg', 3800],
  ['Tandoori Stuffed Mushroom', 'तंदूरी स्टफ्ड मशरूम', 'તંદૂરી સ્ટફ્ડ મશરૂમ', 'Veg starters', true, 54, 'Button mushrooms', 9, 'kg', 3200],
  ['Cheese Corn Balls', 'चीज़ कॉर्न बॉल्स', 'ચીઝ કોર્ન બોલ્સ', 'Veg starters', true, 44, 'Mozzarella & corn', 8, 'kg', 2600],
  ['Veg Manchurian Dry', 'वेज मंचूरियन ड्राई', 'વેજ મંચુરિયન ડ્રાય', 'Veg starters', true, 34, 'Cabbage & carrot balls', 12, 'kg', 1450],
  ['Soya Chaap Malai Tikka', 'मलाई सोया चाप', 'મલાઈ સોયા ચાપ', 'Veg starters', true, 42, 'Soya chaap & cream', 11, 'kg', 2100],
  ['Kothimbir Vadi', 'कोथिंबीर वडी', 'કોથમીર વડી', 'Veg starters', true, 30, 'Besan & coriander', 8, 'kg', 1200],
  ['Tandoori Aloo Nazakat', 'तंदूरी आलू नज़ाकत', 'તંદૂરી આલૂ નઝાકત', 'Veg starters', true, 38, 'Baby potatoes & mawa', 12, 'kg', 1800],

  // 4. Chaat counter (12)
  ['Aloo Tikki Chaat', 'आलू टिक्की चाट', 'આલૂ ટિક્કી ચાટ', 'Chaat counter', true, 34, 'Potatoes & chole', 14, 'kg', 1400],
  ['Pani Puri (Suji & Atta)', 'पानी पूरी', 'પાણીપુરી', 'Chaat counter', true, 26, 'Puris & mint tamarind', 450, 'pcs', 1150],
  ['Dahi Bhalla Papdi Chaat', 'दही भल्ला पापड़ी चाट', 'દહીં ભલ્લા પાપડી ચાટ', 'Chaat counter', true, 36, 'Urad dal bhalla & curd', 12, 'kg', 1650],
  ['Palak Patta Chaat', 'पालक पत्ता चाट', 'પાલક પત્તા ચાટ', 'Chaat counter', true, 38, 'Spinach leaves & besan', 8, 'kg', 1750],
  ['Raj Kachori', 'राज कचोरी', 'રાજ કચોરી', 'Chaat counter', true, 42, 'Kachori shells & fillings', 110, 'pcs', 2200],
  ['Matra Kulcha', 'मटरा कुलचा', 'મટરા કુલચા', 'Chaat counter', true, 36, 'White peas & kulcha', 10, 'kg', 1600],
  ['Banarasi Tamatar Chaat', 'बनारसी टमाटर चाट', 'બનારસી ટામેટા ચાટ', 'Chaat counter', true, 35, 'Desi tomatoes & sev', 12, 'kg', 1550],
  ['Moong Dal Chilla Live', 'मूंग दाल चीला', 'મગની દાળના પુડલા', 'Chaat counter', true, 38, 'Yellow moong & paneer', 9, 'kg', 1750],
  ['Pav Bhaji Live', 'पाव भाजी', 'પાવ ભાજી', 'Chaat counter', true, 44, 'Mixed veg & Amul butter', 15, 'kg', 2300],
  ['Bhel Puri & Sev Puri', 'भेल पूरी और सेव पूरी', 'ભેળપુરી અને સેવપુરી', 'Chaat counter', true, 28, 'Murmura & papdi', 8, 'kg', 1200],
  ['Ram Ladoo with Radish', 'राम लड्डू', 'રામ લડ્ડૂ', 'Chaat counter', true, 28, 'Moong chana dal', 8, 'kg', 1150],
  ['Jodhpur Mirchi Vada', 'जोधपुरी मिर्ची वड़ा', 'જોધપુરી મરચા વડા', 'Chaat counter', true, 32, 'Bhavnagri chillies', 9, 'kg', 1400],

  // 5. Salad and raita (10)
  ['Boondi Raita', 'बूंदी रायता', 'બુંદીનું રાયતું', 'Salad and raita', true, 22, 'Curd & masala boondi', 12, 'kg', 1100],
  ['Pineapple Raita', 'अनानास रायता', 'પાઈનેપલ રાયતું', 'Salad and raita', true, 28, 'Curd & pineapple cubes', 12, 'kg', 1450],
  ['Mix Veg Tadka Raita', 'मिक्स वेज तड़का रायता', 'મિક્સ વેજ વઘારેલું રાયતું', 'Salad and raita', true, 24, 'Curd, cucumber & tomato', 12, 'kg', 1150],
  ['Garden Fresh Green Salad', 'हरा सलाद', 'ગ્રીન સલાડ', 'Salad and raita', true, 18, 'Cucumber, carrot, radish', 12, 'kg', 780],
  ['Kachumber Salad', 'कचूमर सलाद', 'કચુંબર સલાડ', 'Salad and raita', true, 19, 'Finely diced veggies', 11, 'kg', 820],
  ['Russian Salad', 'रशियन सलाद', 'રશિયન સલાડ', 'Salad and raita', true, 34, 'Cream mayo & fruit veg', 10, 'kg', 1700],
  ['Sprouted Moong Corn Salad', 'अंकुरित मूंग कॉर्न सलाद', 'ફણગાવેલા મગ કોર્ન સલાડ', 'Salad and raita', true, 24, 'Sprouts & sweet corn', 8, 'kg', 1100],
  ['Roasted Papad & Masala Papad', 'रोस्टेड एवं मसाला पापड़', 'રોસ્ટેડ અને મસાલા પાપડ', 'Salad and raita', true, 12, 'Urad papad', 120, 'pcs', 600],
  ['Dahi Vada Platter', 'दही वड़ा', 'દહીં વડા', 'Salad and raita', true, 32, 'Lentil vadas & sweet curd', 11, 'kg', 1550],
  ['Sirka Pyaaz & Green Chutney', 'सिरका प्याज़ व हरी चटनी', 'સિરકા ડુંગળી અને લીલી ચટણી', 'Salad and raita', true, 10, 'Baby onions & mint', 7, 'kg', 480],

  // 6. Paneer and vegetables (18)
  ['Paneer Butter Masala', 'पनीर बटर मसाला', 'પનીર બટર મસાલા', 'Paneer and vegetables', true, 64, 'Fresh paneer & butter', 13, 'kg', 4400],
  ['Kadhai Paneer', 'कढ़ाई पनीर', 'કઢાઈ પનીર', 'Paneer and vegetables', true, 60, 'Paneer & capsicum', 13, 'kg', 4100],
  ['Shahi Paneer', 'शाही पनीर', 'શાહી પनीર', 'Paneer and vegetables', true, 66, 'Paneer & cashew gravy', 13, 'kg', 4600],
  ['Palak Paneer', 'पालक पनीर', 'પાલક પનીર', 'Paneer and vegetables', true, 56, 'Paneer & spinach', 12, 'kg', 3700],
  ['Paneer Lababdar', 'पनीर लबाबदार', 'પનીર લબાબદાર', 'Paneer and vegetables', true, 64, 'Paneer & tomato makhani', 13, 'kg', 4350],
  ['Matar Paneer', 'मटर पनीर', 'વટાણા પनीર', 'Paneer and vegetables', true, 54, 'Paneer & green peas', 11, 'kg', 3600],
  ['Paneer Pasanda', 'पनीर पसंदा', 'પનીર પસંદા', 'Paneer and vegetables', true, 70, 'Stuffed paneer & nuts', 13, 'kg', 4900],
  ['Malai Kofta (White Gravy)', 'मलाई कोफ्ता', 'મલાઈ કોફ્તા', 'Paneer and vegetables', true, 60, 'Khoya paneer kofta', 12, 'kg', 4100],
  ['Mix Veg Jaipuri', 'मिक्स वेज जयपुरी', 'મિક્સ વેજ જયપુરી', 'Paneer and vegetables', true, 42, 'Seasonal vegetables', 14, 'kg', 2100],
  ['Subz Diwani Handi', 'सब्ज़ दीवानी हांडी', 'સબ્ઝ દીવાની હાંડી', 'Paneer and vegetables', true, 46, 'Spinach & mixed veggies', 14, 'kg', 2350],
  ['Bhindi Do Pyaza', 'भिंडी दो प्याज़ा', 'ભીંડા દો પ્યાઝા', 'Paneer and vegetables', true, 38, 'Ladyfinger & onions', 12, 'kg', 1800],
  ['Jeera Aloo', 'जीरा आलू', 'જીરા આલૂ', 'Paneer and vegetables', true, 26, 'Boiled potatoes & cumin', 14, 'kg', 950],
  ['Dum Aloo Kashmiri', 'कश्मीरी दम आलू', 'કાશ્મીરી દમ આલૂ', 'Paneer and vegetables', true, 42, 'Baby potatoes & curd', 14, 'kg', 2050],
  ['Gobhi Adraki Masala', 'गोभी अदरकी', 'ફૂલાવર આદુ મસાલા', 'Paneer and vegetables', true, 36, 'Cauliflower & ginger', 14, 'kg', 1650],
  ['Chana Pindi Masala', 'पिंडी छोले', 'પિંડી છોલે', 'Paneer and vegetables', true, 38, 'Kabuli chana & anardana', 9, 'kg', 1750],
  ['Navratan Korma', 'नवरतन कोरमा', 'નવરતન કોરમા', 'Paneer and vegetables', true, 58, 'Dry fruits & pineapple', 12, 'kg', 3850],
  ['Undhiyu (Seasonal Gujarati)', 'उंधियू', 'ઊંધિયું', 'Paneer and vegetables', true, 55, 'Surti papdi & muthiya', 15, 'kg', 3600],
  ['Kaju Curry', 'काजू करी', 'કાજુ કરી', 'Paneer and vegetables', true, 78, 'Whole cashews & gravy', 7, 'kg', 5600],

  // 7. Non-veg main (12)
  ['Butter Chicken (Murgh Makhani)', 'बटर चिकन', 'બટર ચિકન', 'Non-veg main', false, 92, 'Boneless chicken tikka', 16, 'kg', 6200],
  ['Chicken Tikka Masala', 'चिकन टिक्का मसाला', 'ચિકન ટિક્કા મસાલા', 'Non-veg main', false, 90, 'Charred chicken & onion', 16, 'kg', 6000],
  ['Kadhai Chicken', 'कढ़ाई चिकन', 'કઢાઈ ચિકન', 'Non-veg main', false, 86, 'Curry cut chicken', 17, 'kg', 5700],
  ['Murgh Musallam', 'मुर्ग मुसल्लम', 'મુર્ગ મુસલ્લમ', 'Non-veg main', false, 96, 'Chicken & spiced keema', 17, 'kg', 6500],
  ['Mutton Rogan Josh', 'मटन रोगन जोश', 'મટન રોગન જોશ', 'Non-veg main', false, 148, 'Bone-in goat meat', 16, 'kg', 11200],
  ['Laal Maas (Rajasthani)', 'लाल मास', 'લાલ માસ', 'Non-veg main', false, 152, 'Mutton & Mathania chilli', 16, 'kg', 11500],
  ['Rara Mutton', 'रारा मटन', 'રારા મટન', 'Non-veg main', false, 158, 'Mutton & mutton keema', 16, 'kg', 12000],
  ['Chicken Tikka (Tandoori Starter)', 'चिकन टिक्का', 'ચિકન ટિક્કા', 'Non-veg main', false, 84, 'Chicken breast cubes', 14, 'kg', 5600],
  ['Tandoori Chicken', 'तंदूरी चिकन', 'તંદૂરી ચિકન', 'Non-veg main', false, 82, 'Whole chicken quarters', 18, 'kg', 5400],
  ['Amritsari Fish Fry', 'अमृतसरी फिश फ्राई', 'અમૃતસરી ફિશ ફ્રાય', 'Non-veg main', false, 115, 'Sole fish fillets', 14, 'kg', 8200],
  ['Mutton Seekh Kabab', 'मटन सीख कबाब', 'મટન સીખ કબાબ', 'Non-veg main', false, 138, 'Minced mutton & herbs', 14, 'kg', 10200],
  ['Goan Fish Curry', 'गोअन फिश करी', 'ગોઅન ફિશ કરી', 'Non-veg main', false, 112, 'Fish & coconut milk', 14, 'kg', 7900],

  // 8. Dal (7)
  ['Dal Makhani (Slow Cooked)', 'दाल मखनी', 'દાળ મખની', 'Dal', true, 46, 'Black urad, butter & cream', 9, 'kg', 2500],
  ['Dal Tadka (Yellow Arhar)', 'दाल तड़का', 'દાળ તડકા', 'Dal', true, 30, 'Toor dal & ghee tadka', 9, 'kg', 1400],
  ['Dal Panchmel (Rajasthani)', 'पंचमेल दाल', 'પંચમેળ દાળ', 'Dal', true, 34, 'Five lentils & desi ghee', 9, 'kg', 1650],
  ['Gujarati Khatti Meethi Dal', 'गुजराती दाल', 'ગુજરાતી ખાટી મીઠી દાળ', 'Dal', true, 28, 'Toor dal, jaggery & kokum', 8, 'kg', 1300],
  ['Dal Bukhara', 'दाल बुखारा', 'દાળ બુખારા', 'Dal', true, 52, 'Whole black urad & ghee', 9, 'kg', 2900],
  ['Rajma Masala', 'राजमा मसाला', 'રાજમા મસાલા', 'Dal', true, 34, 'Kashmiri red rajma', 9, 'kg', 1600],
  ['Kadhi Pakoda', 'कढ़ी पकोड़ा', 'કઢી પકોડા', 'Dal', true, 30, 'Besan & sour curd', 12, 'kg', 1350],

  // 9. Rice and biryani (10)
  ['Jeera Basmati Pulao', 'जीरा पुलाव', 'જીરા પુલાવ', 'Rice and biryani', true, 28, 'Aged basmati rice', 9, 'kg', 1400],
  ['Subz Dum Biryani', 'वेज दम बिरयानी', 'વેજ દમ બિરયાની', 'Rice and biryani', true, 48, 'Basmati, saffron & veggies', 10, 'kg', 2700],
  ['Matar Pulao', 'मटर पुलाव', 'વટાણા પુલાવ', 'Rice and biryani', true, 32, 'Basmati & green peas', 9, 'kg', 1650],
  ['Kashmiri Pulao', 'कश्मीरी पुलाव', 'કાશ્મીરી પુલાવ', 'Rice and biryani', true, 44, 'Basmati, dry fruits & saffron', 9, 'kg', 2500],
  ['Steamed Basmati Rice', 'सादा बासमती चावल', 'સાદા બાસમતી ભાત', 'Rice and biryani', true, 22, 'Basmati rice', 9, 'kg', 1100],
  ['Veg Fried Rice', 'वेज फ्राइड राइस', 'વેજ ફ્રાઈડ રાઈસ', 'Rice and biryani', true, 34, 'Long grain rice & veggies', 9, 'kg', 1750],
  ['Hyderabadi Chicken Dum Biryani', 'चिकन दम बिरयानी', 'ચિકન દમ બિરયાની', 'Rice and biryani', false, 88, 'Chicken & aged basmati', 16, 'kg', 5900],
  ['Awadhi Mutton Dum Biryani', 'मटन दम बिरयानी', 'મટન દમ બિરયાની', 'Rice and biryani', false, 136, 'Mutton & saffron basmati', 16, 'kg', 9800],
  ['Gatte Ka Pulao', 'गट्टे का पुलाव', 'ગટ્ટે નો પુલાવ', 'Rice and biryani', true, 36, 'Basmati & besan gatte', 9, 'kg', 1850],
  ['Khichdi & Kadhi Bowl', 'खिचड़ी कढ़ी', 'ખીચડી કઢી', 'Rice and biryani', true, 30, 'Moong rice khichdi & ghee', 9, 'kg', 1450],

  // 10. Breads (10)
  ['Butter Naan', 'बटर नान', 'બટર નાન', 'Breads', true, 16, 'Maida & Amul butter', 11, 'kg', 780],
  ['Garlic Naan', 'गार्लिक नान', 'ગાર્લિક નાન', 'Breads', true, 19, 'Maida, butter & garlic', 11, 'kg', 920],
  ['Tandoori Roti', 'तंदूरी रोटी', 'તંદૂરી રોટી', 'Breads', true, 11, 'Whole wheat atta', 11, 'kg', 520],
  ['Missi Roti', 'मिस्सी रोटी', 'મિસ્સી રોટી', 'Breads', true, 15, 'Besan, atta & kasuri methi', 10, 'kg', 740],
  ['Lachha Paratha', 'लच्छा पराठा', 'લચ્છા પરાઠા', 'Breads', true, 18, 'Wheat flour & desi ghee', 10, 'kg', 900],
  ['Stuffed Kulcha (Aloo/Paneer)', 'स्टफ्ड कुलचा', 'સ્ટફ્ડ કુલચા', 'Breads', true, 24, 'Maida & spiced paneer', 11, 'kg', 1200],
  ['Phulka Roti (Ghee)', 'फुल्का रोटी', 'ફુલકા રોટલી', 'Breads', true, 10, 'Chakki atta & ghee', 9, 'kg', 480],
  ['Roomali Roti', 'रुमाली रोटी', 'રુમાલી રોટી', 'Breads', true, 15, 'Fine maida & milk', 9, 'kg', 700],
  ['Puri (Bedmi / Plain)', 'पूरी', 'પૂરી', 'Breads', true, 14, 'Atta & cooking oil', 10, 'kg', 650],
  ['Bajra Rotla with White Butter', 'बाजरी रोटला', 'બાજરીનો રોટલો', 'Breads', true, 18, 'Bajra flour & makhan', 10, 'kg', 850],

  // 11. Desserts (13)
  ['Hot Gulab Jamun', 'गरमागरम गुलाब जामुन', 'ગરમાગરમ ગુલાબ જાંબુ', 'Desserts', true, 28, 'Khoya & sugar syrup', 12, 'kg', 1500],
  ['Moong Dal Halwa (Desi Ghee)', 'मूंग दाल हलवा', 'મગની દાળનો શીરો', 'Desserts', true, 48, 'Yellow moong, ghee & mawa', 10, 'kg', 2900],
  ['Rasmalai (Kesar Pista)', 'केसर रसमलाई', 'કેસર રસમલાઈ', 'Desserts', true, 44, 'Chhena patties & saffron milk', 12, 'kg', 2700],
  ['Gajar Ka Halwa (Seasonal)', 'गाजर का हलवा', 'ગાજરનો હલવો', 'Desserts', true, 42, 'Red carrots, khoya & ghee', 14, 'kg', 2450],
  ['Jalebi with Rabri', 'गरम जलेबी रबड़ी', 'ગરમ જલેબી રબડી', 'Desserts', true, 44, 'Maida batter & thick rabri', 11, 'kg', 2600],
  ['Matka Kulfi', 'मटका कुल्फी', 'મટકા કુલ્ફી', 'Desserts', true, 36, 'Reduced milk & pistachio', 105, 'pcs', 2200],
  ['Vanilla / Butterscotch Ice Cream', 'आइसक्रीम', 'આઈસ્ક્રીમ', 'Desserts', true, 24, 'Premium ice cream tubs', 12, 'L', 1300],
  ['Shahi Tukda', 'शाही टुकड़ा', 'શાહી ટુકડા', 'Desserts', true, 38, 'Ghee bread, rabri & nuts', 10, 'kg', 2200],
  ['Rajbhog Rasgulla', 'राजभोग रसगुल्ला', 'રાજભોગ રસગુલ્લા', 'Desserts', true, 36, 'Stuffed chhena & saffron', 110, 'pcs', 2100],
  ['Chocolate Brownie with Hot Fudge', 'चॉकलेट ब्राउनी', 'ચોકલેટ બ્રાઉની', 'Desserts', true, 45, 'Belgian cocoa & walnut', 8, 'kg', 2700],
  ['Malpua with Rabri', 'मालपुआ रबड़ी', 'માલપુઆ રબડી', 'Desserts', true, 44, 'Khoya batter & rabri', 11, 'kg', 2550],
  ['Puran Poli with Ghee', 'पूरन पोली', 'પૂરણ પોળી', 'Desserts', true, 32, 'Chana dal & jaggery', 10, 'kg', 1650],
  ['Basundi (Kesar Elaichi)', 'बासुंदी', 'કેસર એલચી બાસુંદી', 'Desserts', true, 42, 'Full cream milk & nutmeg', 14, 'L', 2500],

  // 12. Tea/coffee/paan (6)
  ['Masala Chai (Kulhad)', 'कुल्हड़ मसाला चाय', 'કુલડી મસાલા ચા', 'Tea/coffee/paan', true, 16, 'Milk, Assam tea & ginger', 14, 'L', 820],
  ['Filter / Cappuccino Coffee', 'फ़िल्टर / कैपुचीनो कॉफ़ी', 'ફિલ્ટર / કેપુચીનો કોફી', 'Tea/coffee/paan', true, 24, 'Roasted coffee & milk', 14, 'L', 1300],
  ['Banarasi Meetha Paan', 'बनारसी मीठा पान', 'બનારસી મીઠું પાન', 'Tea/coffee/paan', true, 22, 'Betel leaves & gulkand', 110, 'pcs', 1250],
  ['Fire Paan & Smoke Paan', 'फायर पान', 'ફાયર પાન', 'Tea/coffee/paan', true, 35, 'Betel leaves & clove flame', 110, 'pcs', 2100],
  ['Kesar Kahwa (Kashmiri)', 'कश्मीरी केसर कहवा', 'કાશ્મીરી કેસર કહવા', 'Tea/coffee/paan', true, 25, 'Green tea, saffron & almond', 12, 'L', 1400],
  ['Badam Milk (Hot Kulhad)', 'गरम बादाम दूध', 'ગરમ બદામ દૂધ', 'Tea/coffee/paan', true, 30, 'Milk, almond paste & saffron', 15, 'L', 1750],

  // 13. Others (4)
  ['Mineral Water Bottles (200ml)', 'मिनरल वाटर बोतल', 'મિનરલ વોટર બોટલ', 'Others', true, 10, 'Packaged water cases', 12, 'case', 600],
  ['Fresh Fruit Platter (Seasonal)', 'ताज़ा फ्रूट प्लैटर', 'તાજું ફ્રૂટ પ્લેટર', 'Others', true, 42, 'Imported & seasonal fruits', 16, 'kg', 2500],
  ['Live Pasta (Alfredo & Arrabbiata)', 'लाइव पास्ता काउंटर', 'લાઈવ પાસ્તા કાઉન્ટર', 'Others', true, 48, 'Penne, cream & cheese', 10, 'kg', 2800],
  ['Hakka Noodles & Veg Manchurian Gravy', 'हक्का नूडल्स व मंचूरियन', 'હક્કા નૂડલ્સ અને મંચુરિયન', 'Others', true, 42, 'Noodles & exotic veggies', 12, 'kg', 2250]
];

const DISHES_SEED = RAW_DISHES.map((row, idx) => {
  const [name_en, name_hi, name_gu, category, is_veg, base_portion_cost, ing, qty, unit, ingCost] = row;
  return {
    id: dishUuid(idx + 1),
    tenant_id: null, // Global standard library
    name_en,
    name_hi,
    name_gu,
    category,
    is_veg,
    base_portion_cost,
    photo_url: '',
    recipe_json: [
      { ingredient: ing, qty_per_100: qty, unit, estimated_cost: ingCost },
      { ingredient: 'Spices, oil/ghee & seasoning', qty_per_100: 1.5, unit: 'kg', estimated_cost: Math.round(ingCost * 0.22) }
    ],
    is_active: true
  };
});

// Preset Packages matching PRD F11.10
const findIds = (names) =>
  names
    .map((n) => DISHES_SEED.find((d) => d.name_en.toLowerCase() === n.toLowerCase()))
    .filter(Boolean)
    .map((d) => d.id);

const PACKAGES_SEED = [
  {
    id: pkgUuid(1),
    name: 'Silver Veg',
    description: 'Classic vegetarian celebration menu with 1 welcome drink, 2 starters, chaat, 2 mains, dal, rice, breads & dessert.',
    plate_rate: 950,
    dish_ids: findIds([
      'Jaljeera Jeera Soda',
      'Roasted Tomato Basil Shorba',
      'Paneer Tikka Shashlik',
      'Hara Bhara Kabab',
      'Aloo Tikki Chaat',
      'Boondi Raita',
      'Garden Fresh Green Salad',
      'Kadhai Paneer',
      'Mix Veg Jaipuri',
      'Dal Tadka (Yellow Arhar)',
      'Jeera Basmati Pulao',
      'Butter Naan',
      'Tandoori Roti',
      'Hot Gulab Jamun',
      'Mineral Water Bottles (200ml)'
    ])
  },
  {
    id: pkgUuid(2),
    name: 'Gold Veg',
    description: 'Grand wedding banquet with premium mocktails, 4 starters, 3 live chaats, signature paneer, dal makhani, dum biryani & 3 desserts.',
    plate_rate: 1350,
    dish_ids: findIds([
      'Kesar Badam Thandai',
      'Virgin Mojito',
      'Palak Badam Shorba',
      'Paneer Malai Tikka',
      'Dahi Ke Kebab',
      'Crispy Corn Salt & Pepper',
      'Tandoori Stuffed Mushroom',
      'Pani Puri (Suji & Atta)',
      'Palak Patta Chaat',
      'Pav Bhaji Live',
      'Pineapple Raita',
      'Russian Salad',
      'Paneer Lababdar',
      'Malai Kofta (White Gravy)',
      'Subz Diwani Handi',
      'Dal Makhani (Slow Cooked)',
      'Subz Dum Biryani',
      'Butter Naan',
      'Garlic Naan',
      'Missi Roti',
      'Moong Dal Halwa (Desi Ghee)',
      'Rasmalai (Kesar Pista)',
      'Banarasi Meetha Paan'
    ])
  },
  {
    id: pkgUuid(3),
    name: 'Royal Non Veg',
    description: 'Palatial feast featuring tandoori & Mughlai delicacies alongside luxury vegetarian signatures and live desserts.',
    plate_rate: 1850,
    dish_ids: findIds([
      'Kesar Badam Thandai',
      'Fresh Watermelon Mint Cooler',
      'Chicken Clear Herbs Soup',
      'Paneer Malai Tikka',
      'Chicken Tikka (Tandoori Starter)',
      'Mutton Seekh Kabab',
      'Amritsari Fish Fry',
      'Dahi Bhalla Papdi Chaat',
      'Kachumber Salad',
      'Pineapple Raita',
      'Butter Chicken (Murgh Makhani)',
      'Mutton Rogan Josh',
      'Paneer Butter Masala',
      'Dal Bukhara',
      'Awadhi Mutton Dum Biryani',
      'Garlic Naan',
      'Lachha Paratha',
      'Jalebi with Rabri',
      'Matka Kulfi',
      'Fire Paan & Smoke Paan'
    ])
  },
  {
    id: pkgUuid(4),
    name: 'Hi Tea',
    description: 'Curated high-tea & Mehndi afternoon spread with kulhad chai, coffee, chaat counter, snacks & sweets.',
    plate_rate: 680,
    dish_ids: findIds([
      'Aam Panna Mint',
      'Fresh Watermelon Mint Cooler',
      'Veg Spring Roll',
      'Cheese Corn Balls',
      'Kothimbir Vadi',
      'Pani Puri (Suji & Atta)',
      'Moong Dal Chilla Live',
      'Bhel Puri & Sev Puri',
      'Masala Chai (Kulhad)',
      'Filter / Cappuccino Coffee',
      'Hot Gulab Jamun',
      'Chocolate Brownie with Hot Fudge'
    ])
  }
];

module.exports = {
  CATEGORIES,
  DISHES_SEED,
  PACKAGES_SEED
};

