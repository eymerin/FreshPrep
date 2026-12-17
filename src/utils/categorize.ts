const CATEGORY_ORDER = [
  'Produce',
  'Proteins',
  'Grains & Carbs',
  'Dairy',
  'Canned & Dry Goods',
  'Condiments & Spices',
  'Frozen',
  'Other',
];

export type ShoppingCategory = (typeof CATEGORY_ORDER)[number];

// Each rule matches whole words or phrases (plural allowed), so "egg" never matches "eggplant".
// Boundaries are Unicode-aware, so "jalapeño" counts as one word.
// Rules run top to bottom and the first match wins, so specific phrases come before the
// single words they contain ("chicken stock" before "chicken", "red pepper flakes" before "red pepper").
const words = (...list: string[]) => new RegExp(`(?<!\\p{L})(?:${list.join('|')})(?:e?s)?(?!\\p{L})`, 'u');

const RULES: [string, RegExp][] = [
  ['Frozen', words('frozen')],

  // Ground/minced meat is protein, even though "ground" usually means a spice.
  ['Proteins', words('(?:ground|minced?) (?:beef|pork|turkey|chicken|lamb|meat|veal|bison)', 'mince')],

  // Nuts stay nuts when ground or flaked (baking aisle), and dried fruit is dry goods, not a spice.
  ['Canned & Dry Goods', words('(?:ground|flaked) (?:almond|hazelnut)', 'dried (?:apricot|cranberr(?:y|ie)|fruit|fig|date)')],

  // Anything dried, ground or powdered is a spice ("garlic powder", "ground ginger", "chilli flakes").
  ['Condiments & Spices', words('ground', 'dried', 'powder', 'powdered', 'flake', 'seed', 'seasoning', 'spice',
    'extract', 'essence')],

  // Fresh produce whose names contain a word from a later group.
  ['Produce', words('green bean', 'runner bean', 'broad bean', 'bean ?sprout', 'sugar snap', 'snap pea',
    '(?:bell|red|green|yellow|orange|sweet) pepper', 'peppers', 'jalapeño', 'jalapeno', 'coriander leave',
    'fresh coriander', 'spring onion', 'pickled ginger', 'garlic', 'ginger')],

  // Plant milks sit with dairy; oils and vinegars with condiments (before "olive" and "almond" below).
  ['Dairy', words('(?:almond|oat|soy|soya|rice|cashew) milk')],
  ['Condiments & Spices', words('oil', 'vinegar')],

  // Broths, nuts, nut butters, canned and baking goods, before proteins and dairy claim their words.
  ['Canned & Dry Goods', words('stock', 'broth', 'stock cube', 'bouillon', 'peanut butter', 'almond butter',
    'coconut milk', 'coconut cream', 'almond', 'walnut', 'peanut', 'cashew', 'pecan', 'pine nut', 'hazelnut',
    'pistachio', 'macadamia', 'tinned', 'canned', '(?:chopped|diced|crushed) tomato', 'tomato puree', 'tomato paste',
    'passata', 'tomato sauce', '(?:butter|kidney|black|pinto|cannellini|baked|haricot) bean', 'bean', 'lentil',
    'chickpea', 'edamame', 'olive', 'pickle', 'caper', 'hummus', 'tahini', 'salsa', 'teriyaki sauce',
    '(?:caster|icing|brown|granulated|demerara|muscovado)? ?sugar', 'baking powder', 'baking soda',
    'bicarbonate of soda', 'yeast', 'cornflour', 'cornstarch', 'corn starch', 'cocoa', 'chocolate', 'chocolate chip',
    'gelatine', 'gelatin', 'raisin', 'sultana', 'apricot', 'cranberr(?:y|ie)', 'desiccated coconut')],

  ['Condiments & Spices', words('salt', '(?:black|white|cayenne) pepper', 'pepper', 'peppercorn', 'cayenne',
    'paprika', 'cumin', 'turmeric', 'cinnamon', 'cinnamon stick', 'nutmeg', 'clove', 'cardamom', 'allspice',
    'garam masala', 'curry paste', 'saffron', 'star anise', 'bay lea(?:f|ve)', 'msg', 'sauce', 'sriracha', 'ketchup',
    'mayonnaise', 'mayo', 'mustard', 'dijon', 'honey', 'syrup', 'jam', 'miso', 'harissa', 'pesto', 'wine', 'mirin',
    'sherry')],

  ['Proteins', words('chicken', 'beef', 'steak', 'pork', 'bacon', 'ham', 'lamb', 'turkey', 'sausage', 'chorizo',
    'salami', 'prosciutto', 'pancetta', 'duck', 'venison', 'veal', 'goat', 'salmon', 'tuna', 'cod', 'haddock',
    'tilapia', 'trout', 'mackerel', 'sardine', 'anchov(?:y|ie)', 'fish', 'prawn', 'shrimp', 'crab', 'lobster', 'mussel',
    'clam', 'scallop', 'squid', 'egg', 'tofu', 'tempeh', 'seitan', 'meat', 'fillet', 'breast', 'thigh', 'chop')],

  ['Dairy', words('milk', 'cheese', 'cheddar', 'parmesan', 'parmigiano', 'mozzarella', 'feta', 'ricotta', 'halloumi',
    'paneer', 'gruyere', 'brie', 'butter', 'cream', 'creme fraiche', 'crème fraîche', 'yogurt', 'yoghurt', 'tzatziki',
    'ghee', 'buttermilk')],

  ['Grains & Carbs', words('rice', 'pasta', 'spaghetti', 'penne', 'linguine', 'fettuccine', 'tagliatelle',
    'macaroni', 'lasagne', 'lasagna', 'noodle', 'orzo', 'couscous', 'quinoa', 'bulgur', 'barley', 'farro', 'polenta',
    'oat', 'flour', 'bread', 'breadcrumb', 'panko', 'tortilla', 'wrap', 'pitta', 'pita', 'naan', 'bun', 'roll',
    'bagel', 'potato', 'hash brown', 'gnocchi', 'grain')],

  ['Produce', words('onion', 'shallot', 'leek', 'scallion', 'chive', 'carrot', 'celery', 'tomato', 'cucumber',
    'lettuce', 'spring mix', 'spinach', 'kale', 'chard', 'cabbage', 'bok choy', 'pak choi', 'broccoli', 'cauliflower',
    'courgette', 'zucchini', 'aubergine', 'eggplant', 'mushroom', 'pea', 'corn', 'sweetcorn', 'asparagus',
    'brussels sprout', 'sprout', 'squash', 'pumpkin', 'beetroot', 'beet', 'radish', 'turnip', 'parsnip', 'fennel',
    'artichoke', 'okra', 'avocado', 'chilli', 'chili', 'chile', 'lemon', 'lime', 'orange', 'apple', 'pear', 'banana',
    'mango', 'pineapple', 'grape', 'peach', 'plum', 'cherr(?:y|ie)', '(?:straw|blue|rasp|black)?berr(?:y|ie)', 'melon',
    'kiwi', 'fruit', 'parsley', 'cilantro', 'coriander', 'basil', 'mint', 'rosemary', 'thyme', 'oregano', 'dill',
    'sage', 'tarragon', 'lemongrass', 'herb')],
];

export function categorizeIngredient(name: string): ShoppingCategory {
  const n = name.toLowerCase().replace(/[^\p{L}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
  for (const [category, re] of RULES) if (re.test(n)) return category;
  return 'Other';
}

// Map Protein Plate slot labels to categories
export function categorizeSlotLabel(label: string): string {
  const l = label.toLowerCase();
  if (l.includes('protein')) return 'Proteins';
  if (l.includes('carb')) return 'Grains & Carbs';
  if (l.includes('vegetable') || l.includes('veg')) return 'Produce';
  return 'Other';
}

export { CATEGORY_ORDER };
