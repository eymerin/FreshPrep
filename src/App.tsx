import { useEffect, useState } from 'react';
import { useAppStore } from './store';
import { useWidgetSync } from './hooks/useWidgetSync';
import { useNotificationCheck } from './hooks/useNotificationCheck';
import { useExpiryNotifications } from './hooks/useExpiryNotifications';
import { useAndroidBack } from './hooks/back';
import { useActivityTracking } from './analytics/useActivityTracking';
import { useHubAutoSync } from './integrations/hub/connection';
import { onHubItem } from './integrations/hub/contracts/client.ts';
import { useShownMeal } from './hooks/useShownMeal';
import { useSwitch } from './hooks/motion';
import Layout from './components/Layout';
import PlanScreen from './components/PlanScreen';
import PrepScreen from './components/PrepScreen';
import MealsScreen from './components/MealsScreen';
import ScheduleScreen from './components/ScheduleScreen';
import RecipesScreen from './components/RecipesScreen';
import ProfileScreen from './components/ProfileScreen';
import OnboardingScreen from './components/OnboardingScreen';

type Tab = 'plan' | 'prep' | 'schedule' | 'meals' | 'recipes' | 'profile';

export default function App() {
  const onboardingComplete = useAppStore((s) => s.onboardingComplete);
  const [activeTab, setActiveTab] = useState<Tab>('schedule');
  useWidgetSync();
  useNotificationCheck();
  useExpiryNotifications(() => setActiveTab('meals'));
  useAndroidBack(!onboardingComplete || activeTab === 'schedule', () => setActiveTab('schedule'));
  useActivityTracking();
  useHubAutoSync();

  // The Hub opened FreshPrep for one of today's meals.
  const [meal, setMeal] = useState<{ name: string; at: number } | null>(null);
  useEffect(() => onHubItem((item) => {
    if (item.kind !== 'meal') return;
    (document.activeElement as HTMLElement | null)?.blur?.(); // a field being typed in saves when it loses focus
    useAppStore.getState().setCalendarSubTab('daily');
    setActiveTab('schedule');
    setMeal({ name: item.name, at: Date.now() });
  }), []);
  useShownMeal(meal);

  // Plan has a button fixed to the screen, which only a plain fade leaves in place.
  const tabFade = useSwitch(activeTab);
  const fade = tabFade && activeTab === 'plan' ? 'm-fade' : tabFade;

  if (!onboardingComplete) {
    return <OnboardingScreen onPlan={() => setActiveTab('plan')} />;
  }

  const navigate = (tab: string) => setActiveTab(tab as Tab);

  return (
    <Layout activeTab={activeTab} onTabChange={setActiveTab}>
      <div key={activeTab} className={fade}>
        {activeTab === 'plan'     && <PlanScreen onNavigate={navigate} />}
        {activeTab === 'prep'     && <PrepScreen onNavigate={navigate} />}
        {activeTab === 'schedule' && <ScheduleScreen key={meal?.at} onNavigate={navigate} />}
        {activeTab === 'meals'    && <MealsScreen onNavigate={navigate} />}
        {activeTab === 'recipes'  && <RecipesScreen />}
        {activeTab === 'profile'  && (
          <ProfileScreen onClose={() => setActiveTab('schedule')} pageMode onNavigate={navigate} />
        )}
      </div>
    </Layout>
  );
}
