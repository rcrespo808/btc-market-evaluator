/** Browser event used to poke client widgets (chart, etc.) into a manual reload. */
export const DATA_REFRESH_EVENT = 'bme:data-refresh';

export function requestDataRefresh(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(DATA_REFRESH_EVENT));
}
