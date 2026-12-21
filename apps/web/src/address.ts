// What the address says: the job (?job=…), the saved workflow (?workflow=…) and the tab
// (?view=workflow), so a reload or a shared link opens the same screen.

export type Tab = 'video' | 'workflow';
export type Address = { job: string | null; workflow: string | null; tab: Tab };

export function readAddress(search: string): Address {
  const params = new URLSearchParams(search);
  return {
    job: params.get('job'),
    workflow: params.get('workflow'),
    tab: params.get('view') === 'workflow' ? 'workflow' : 'video',
  };
}

export function writeAddress({ job, workflow, tab }: Address): string {
  const params = new URLSearchParams();
  if (job) params.set('job', job);
  if (workflow) params.set('workflow', workflow);
  if (tab === 'workflow') params.set('view', tab);
  return params.size > 0 ? `?${params}` : '';
}
