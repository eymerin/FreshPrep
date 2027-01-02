// What FreshPrep tells people about where their data goes. Keep every line true to the code:
//   Hub    events.ts (what's sent) and receive.ts (recipes that arrive)
//   USDA   utils/usda.ts, and the searches in RecipesScreen.tsx
//   closed HubSendJob.java, in the Android app only
//   phone  the saved stores, and allowBackup in AndroidManifest.xml
// sharing.test.ts fails when events.ts starts sending a field these lines don't cover.

export const HUB_SENDS = [
  'Each prep: the recipe’s name, servings, date, and fridge or freezer',
  'Each meal eaten: the recipe’s name, meal time, date, calories, protein, carbs and fat',
  'Food that expired or was tossed: the recipe’s name and servings lost',
  'Your planned meals for today and the next 7 days: name, meal time, calories, protein, carbs, fat, and whether you’ve eaten it',
  'Your goals: meals a week, calories, protein, carbs and fat',
];

export const hubKeeps = (phone: boolean) =>
  `This includes your past activity.${phone ? ' Anything still waiting is also sent while FreshPrep is closed.' : ''} Disconnecting stops this, but doesn’t delete what the Hub already has.`;

export const USDA_NOTE = 'When you search for a food, what you type goes to the USDA nutrition database. So does the food you pick, to get its serving sizes. Recipe photos load from the sites they’re on, which see your internet address.';

export function privacyText(connected: boolean): { title: string; hub: string } {
  return connected
    ? { title: 'Saved on this device, and shared with your Hub', hub: 'You’re connected to the Hub, so FreshPrep also sends it:' }
    : { title: 'Your data is saved on this device', hub: 'Nothing goes to the Hub unless you connect it in Settings, or you’re signed in to the Hub app on this phone. Once connected, FreshPrep sends it:' };
}

/** Goes in the backup file, where it can't follow the connection: say what's true either way. */
export const BACKUP_NOTE = 'Everything FreshPrep had saved on this device. If it was connected to the Hub, the preps, meals, expired food, meal plan and goals in it were also sent there.';
