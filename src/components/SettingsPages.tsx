// Settings: a list with the current values, and a page for each longer group.

import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useAppStore } from '../store';
import { useTips } from '../store/tips';
import { allowNotifications, notificationsAllowed } from '../hooks/useExpiryNotifications';
import { hubConfigured, useHubStore } from '../integrations/hub/connection';
import { alertsSummary, goalsSummary, hubSummary, prepSummary } from '../utils/settingsSummary';
import type { UserPrefs } from '../types';
import HubSettings from './HubSettings';
import YourData from './YourData';
import { Choices, errorText, Group, LinkRow, NumberRow, SHIELD, SwitchRow } from './SettingsUI';

export type SettingsPage = 'goals' | 'prep' | 'alerts' | 'hub' | 'data';

export const PAGE_TITLES: Record<SettingsPage, string> = {
  goals: 'Daily goals', prep: 'Meals and prep', alerts: 'Alerts', hub: 'Hub', data: 'Your data',
};
export const PAGE_ICONS: Record<SettingsPage, string> = {
  goals: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-4a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
  prep: 'M6 10h12v7a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-7ZM4 10h16M9 10V8.5C9 7.7 10.3 7 12 7s3 .7 3 1.5V10',
  alerts: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0',
  hub: 'M13.5 10.5a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1M10.5 13.5a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1',
  data: SHIELD,
};

export function SettingsList({ current, open }: { current?: SettingsPage; open: (page: SettingsPage) => void }) {
  const goals = useAppStore((s) => s.nutritionGoals);
  const prefs = useAppStore((s) => s.userPrefs);
  const alerts = useAppStore((s) => s.notificationSettings);
  const unit = useAppStore((s) => s.measurementUnit);
  const setUnit = useAppStore((s) => s.setMeasurementUnit);
  const email = useHubStore((s) => s.email);
  const lastError = useHubStore((s) => s.lastError);
  const tipsSeen = useTips((s) => s.seen.length > 0);
  const showTips = useTips((s) => s.showAgain);

  const row = (page: SettingsPage, value: string) => (
    <LinkRow icon={PAGE_ICONS[page]} title={PAGE_TITLES[page]} value={value} current={current === page} opens={page} onClick={() => open(page)} />
  );
  return (
    <div className="space-y-6">
      <Group label="Planning">
        {row('goals', goalsSummary(goals))}
        {prefs && row('prep', prepSummary(prefs))}
      </Group>
      <Group label="App">
        {row('alerts', alertsSummary(alerts))}
        <Choices joined label="Measurement units" value={unit} onChange={setUnit}
          options={[{ v: 'imperial' as const, label: 'Ounces (oz)' }, { v: 'metric' as const, label: 'Grams (g)' }]} />
        <div className="flex items-center justify-between gap-3 pl-4 pr-2 py-1.5 min-h-[56px]">
          <p className="text-sm font-medium text-brand-muted">Tips</p>
          {tipsSeen
            ? <button onClick={showTips} className="min-h-[44px] px-2 text-sm font-semibold text-brand-accent-text">Show tips again</button>
            : <p role="status" className="pr-2 text-xs text-brand-muted/80 text-right">Showing as you open each page</p>}
        </div>
      </Group>
      <Group label="Data">
        {hubConfigured && row('hub', hubSummary({ email, lastError }))}
        {row('data', 'What’s saved and shared, back up, erase')}
      </Group>
    </div>
  );
}

export function SettingsDetail({ page, open }: { page: SettingsPage; open: (page: SettingsPage) => void }) {
  if (page === 'goals') return <Goals />;
  if (page === 'prep') return <Prep />;
  if (page === 'alerts') return <Alerts />;
  if (page === 'hub') return <HubSettings onOpenData={() => open('data')} />;
  return <YourData />;
}

function Goals() {
  const goals = useAppStore((s) => s.nutritionGoals);
  const update = useAppStore((s) => s.updateNutritionGoals);
  return (
    <Group>
      <NumberRow label="Calories" unit="kcal" value={goals.calories} onChange={(calories) => update({ calories })} />
      <NumberRow label="Protein" unit="g" value={goals.protein} onChange={(protein) => update({ protein })} />
      <NumberRow label="Carbs" unit="g" value={goals.carbs} onChange={(carbs) => update({ carbs })} />
      <NumberRow label="Fat" unit="g" value={goals.fat} onChange={(fat) => update({ fat })} />
    </Group>
  );
}

function Prep() {
  const prefs = useAppStore((s) => s.userPrefs);
  const update = useAppStore((s) => s.updateUserPrefs);
  if (!prefs) return null;

  function toggleType(type: UserPrefs['mealTypes'][number]) {
    const on = prefs!.mealTypes.includes(type);
    const mealTypes = on ? prefs!.mealTypes.filter((t) => t !== type) : [...prefs!.mealTypes, type];
    if (mealTypes.length > 0) update({ mealTypes }); // at least one stays on
  }
  return (
    <Group>
      <Choices label="Meals per week" value={prefs.mealsPerWeek} onChange={(mealsPerWeek) => update({ mealsPerWeek })}
        options={[...new Set([3, 5, 7, 10, 14, 21, prefs.mealsPerWeek])].sort((a, b) => a - b).map((v) => ({ v, label: String(v) }))} />
      <Choices label="Meal types" value={prefs.mealTypes} onChange={toggleType}
        options={[{ v: 'breakfast' as const, label: 'Breakfast' }, { v: 'lunch' as const, label: 'Lunch' }, { v: 'snack' as const, label: 'Snack' }, { v: 'dinner' as const, label: 'Dinner' }]} />
      <Choices label="Prep frequency" value={prefs.prepFrequency} onChange={(prepFrequency) => update({ prepFrequency })}
        options={[{ v: '1x' as const, label: 'Once a week' }, { v: '2x' as const, label: 'Twice a week' }, { v: 'flexible' as const, label: 'Flexible' }]} />
    </Group>
  );
}

function Alerts() {
  const settings = useAppStore((s) => s.notificationSettings);
  const update = useAppStore((s) => s.updateNotificationSettings);
  return (
    <div className="space-y-4">
      <Group><SwitchRow label="All alerts" checked={settings.enabled} onChange={(enabled) => update({ enabled })} /></Group>
      {settings.enabled && (
        <>
          <Group>
            <SwitchRow label="Expiring meals" checked={settings.expiryEnabled} onChange={(expiryEnabled) => update({ expiryEnabled })} />
            {settings.expiryEnabled && (
              <Choices label="When they have this long left" value={settings.expiryThresholdDays} onChange={(expiryThresholdDays) => update({ expiryThresholdDays })}
                options={[{ v: 1 as const, label: '1 day' }, { v: 2 as const, label: '2 days' }, { v: 3 as const, label: '3 days' }]} />
            )}
            {settings.expiryEnabled && Capacitor.isNativePlatform() && <PhoneExpiry />}
          </Group>
          <Group>
            <SwitchRow label="Low inventory" checked={settings.inventoryEnabled} onChange={(inventoryEnabled) => update({ inventoryEnabled })} />
            {settings.inventoryEnabled && (
              <Choices label="When this many or fewer are left" value={settings.inventoryThreshold} onChange={(inventoryThreshold) => update({ inventoryThreshold })}
                options={[{ v: 2 as const, label: '2 meals' }, { v: 3 as const, label: '3 meals' }, { v: 5 as const, label: '5 meals' }]} />
            )}
          </Group>
          {(settings.expiryEnabled || settings.inventoryEnabled) && (
            <Group>
              <Choices label="Repeat alerts in the app" value={settings.minIntervalHours} onChange={(minIntervalHours) => update({ minIntervalHours })}
                options={[{ v: 4 as const, label: 'Every 4h' }, { v: 8 as const, label: 'Every 8h' }, { v: 24 as const, label: 'Once daily' }]} />
            </Group>
          )}
        </>
      )}
    </div>
  );
}

/** The phone's own notification about expiring food. It asks for permission only when turned on. */
function PhoneExpiry() {
  const settings = useAppStore((s) => s.notificationSettings);
  const update = useAppStore((s) => s.updateNotificationSettings);
  const [blocked, setBlocked] = useState(false);
  const on = !!settings.phoneExpiry;

  // Turned on here, but blocked in the phone's settings since.
  useEffect(() => {
    if (on) void notificationsAllowed().then((ok) => setBlocked(!ok));
  }, [on]);

  async function change(next: boolean) {
    setBlocked(false);
    if (next && !(await allowNotifications())) { setBlocked(true); return; }
    update({ phoneExpiry: next });
  }
  return (
    <>
      <SwitchRow label="Phone notification" note="Once a day at most, also when FreshPrep is closed" checked={on && !blocked} onChange={(v) => void change(v)} />
      {blocked && <p role="alert" className={`px-4 py-3 ${errorText}`}>Your phone is blocking FreshPrep's notifications. Allow them in the phone's settings, then turn this on.</p>}
      {on && !blocked && (
        <Choices label="Time" value={settings.preferredHour} onChange={(preferredHour) => update({ preferredHour })}
          options={[{ v: 7, label: '7am' }, { v: 8, label: '8am' }, { v: 10, label: '10am' }, { v: 12, label: 'Noon' }, { v: 18, label: '6pm' }, { v: 20, label: '8pm' }]} />
      )}
    </>
  );
}
