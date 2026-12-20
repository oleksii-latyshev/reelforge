// What the address says: the job (?job=…) and the tab (?view=workflow), so a reload or a shared
// link opens the same screen.

export type Tab = 'video' | 'workflow';
export type Address = { job: string | null; tab: Tab };

export function readAddress(search: string): Address {
  const params = new URLSearchParams(search);
  return { job: params.get('job'), tab: params.get('view') === 'workflow' ? 'workflow' : 'video' };
}

export function writeAddress({ job, tab }: Address): string {
  const params = new URLSearchParams();
  if (job) params.set('job', job);
  if (tab === 'workflow') params.set('view', tab);
  return params.size > 0 ? `?${params}` : '';
}
