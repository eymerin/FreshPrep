import type { Recipe } from '../types';

// How to cook the starter recipes. Amounts stay out of the steps, because the ingredient list scales
// with the plan. Temperatures, the 2 hours and "firm eggs" follow the FDA's Safe Food Handling page:
// https://www.fda.gov/food/buy-store-serve-safe-food/safe-food-handling
export const STARTER_COOKING: Record<string, Required<Pick<Recipe, 'steps' | 'minutes'>>> = {
  'protein-plate': {
    minutes: 45,
    steps: [
      'Start the carb. Simmer rice, quinoa or pasta for the time on the package, or roast or boil potatoes until a fork goes in easily.',
      'Season the protein and cook it in a hot pan or the oven.',
      'Check the thickest part with a food thermometer: 165°F for chicken and ground turkey, 145°F for steak, pork and salmon. Let steak and pork rest 3 minutes.',
      'Steam or roast the vegetable until just tender. Spinach only needs a minute or two in the pan.',
      'Pack it all into a container and refrigerate within 2 hours of cooking.',
    ],
  },
  'rice-bowl': {
    minutes: 30,
    steps: [
      'Rinse the rice and cook it for the time on the package.',
      'While it cooks, chop the cucumber, tomatoes and the other fresh toppings.',
      'Heat any beans, corn, edamame or bok choy until hot. Cook shrimp until it is pearly and opaque all the way through.',
      'Divide the rice between containers and add the cooked toppings. Refrigerate within 2 hours of cooking.',
      'Keep the spring mix, oil and any sauce or avocado apart, and add them when you eat.',
    ],
  },
  'breakfast-burrito': {
    minutes: 40,
    steps: [
      'Brown the sausage, breaking it up, until a food thermometer reads 160°F, or 165°F for turkey or chicken sausage.',
      'Cook the hash browns in the same pan until crisp, then set both aside.',
      'Whisk the eggs with salt and pepper and scramble them until firm, with no runny egg left.',
      'Warm the tortillas, fill them with the sausage, hash browns, eggs and cheese, and roll them up.',
      'Wrap each one and refrigerate or freeze within 2 hours of cooking.',
      'To eat, heat until steaming hot all the way through (165°F).',
    ],
  },
  'turkey-bolognese': {
    minutes: 50,
    steps: [
      'Chop the onion, carrots and celery small, and soften them in the oil for about 8 minutes.',
      'Add the garlic and turkey. Cook, breaking the meat up, until no pink is left and it reaches 165°F.',
      'Stir in the tomatoes and Italian seasoning, and simmer on low for about 25 minutes.',
      'Cook the pasta for the time on the package and drain it.',
      'Mix, divide into containers and refrigerate within 2 hours of cooking. Freeze what you won\'t eat in the next few days.',
    ],
  },
  'lemon-chicken-orzo': {
    minutes: 25,
    steps: [
      'Cut the chicken into bite-size pieces and brown it in the oil until it reaches 165°F. Set it aside.',
      'In the same skillet, cook the garlic for 30 seconds, then stir in the dry orzo for a minute.',
      'Pour in the broth, cover and simmer, stirring now and then, until the orzo is tender, about 10 minutes.',
      'Stir in the spinach until it wilts, then the chicken, lemon juice and parmesan.',
      'Divide into containers and refrigerate within 2 hours of cooking.',
    ],
  },
  'smashed-chickpea-feta': {
    minutes: 15,
    steps: [
      'Drain and rinse the chickpeas, then smash them roughly with a fork.',
      'Wash and dice the cucumber and tomatoes, and finely chop the red onion.',
      'Stir everything together with the feta, lemon juice and olive oil.',
      'Divide into containers and put them straight in the fridge.',
    ],
  },
  'overnight-oats': {
    minutes: 10,
    steps: [
      'Stir the oats, yogurt, chia seeds and almond milk together in a bowl.',
      'Divide between jars and close them.',
      'Refrigerate overnight so the oats soften.',
      'Slice the banana on top when you eat.',
    ],
  },
  'cottage-cheese-scramble': {
    minutes: 15,
    steps: [
      'Whisk the eggs and cottage cheese together.',
      'Heat the oil, soften the tomatoes for 2 minutes, then stir in the spinach until it wilts.',
      'Pour in the eggs and stir on medium-low until firm, with no runny egg left (160°F).',
      'Divide into containers and refrigerate within 2 hours of cooking.',
      'To eat, heat until steaming hot all the way through (165°F).',
    ],
  },
  'protein-hummus-plate': {
    minutes: 15,
    steps: [
      'Peel the hard-boiled eggs and cut them in half.',
      'Wash the vegetables, and cut the cucumber and carrots into sticks.',
      'Divide the hummus between containers and add the eggs and vegetables.',
      'Put them straight in the fridge.',
    ],
  },
};

/** Gives a starter recipe its steps and time, when it has none of its own and is still the same dish. */
export function withStarterCooking(recipe: Recipe, starters: Recipe[]): Recipe {
  const cooking = STARTER_COOKING[recipe.id];
  const starter = starters.find((r) => r.id === recipe.id);
  if (!cooking || !starter || recipe.steps?.length || recipe.minutes) return recipe;
  const dish = (r: Recipe) => JSON.stringify([
    r.name,
    (r.coreIngredients ?? []).map((i) => i.name),
    (r.slots ?? []).map((s) => (s.options ?? []).map((o) => o.name)),
    (r.variants ?? []).map((v) => [v.name, (v.additionalIngredients ?? []).map((i) => i.name)]),
  ]);
  return dish(recipe) === dish(starter) ? { ...recipe, ...cooking } : recipe;
}
