import type { FreshPrepWidgetPlugin, WidgetPayload } from '../plugins/widgetPlugin';

type Target = Pick<FreshPrepWidgetPlugin, 'updateWidgetData' | 'updateShoppingList'>;

/** Sends widget data only when it differs from what was last sent. A failed send is tried again. */
export function createWidgetSender(plugin: Target) {
  const last: Record<string, string | null> = {};
  const sendIfChanged = (name: string, value: string, send: () => Promise<void>) => {
    if (last[name] === value) return;
    last[name] = value;
    send().catch(() => { if (last[name] === value) last[name] = null; });
  };

  return (data: WidgetPayload, itemsJson: string) => {
    sendIfChanged('data', JSON.stringify(data), () => plugin.updateWidgetData(data));
    sendIfChanged('shopping', itemsJson, () => plugin.updateShoppingList({ itemsJson }));
  };
}
