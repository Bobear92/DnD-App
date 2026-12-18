import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { STATUSES, TYPE_SUGGESTIONS } from './organizationData';

const STATUS_STYLES = {
  active: 'text-green-400',
  disbanded: 'text-red-400',
  secret: 'text-amber-400',
  unknown: 'text-muted-foreground',
};

const NO_STATUS = '__none__'; // Radix reserves the empty string

export function StatusBadge({ status }) {
  if (!status) return null;
  return <Badge variant="outline" className={cn('bg-card', STATUS_STYLES[status])}>{STATUSES[status] ?? status}</Badge>;
}

/** Type (typed in, with suggestions) and status: the same two inputs on the create form and the page. */
export function TypeAndStatusFields({ idPrefix, orgType, status, onChange }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-type`}>Type</Label>
        <Input id={`${idPrefix}-type`} value={orgType} maxLength={100} list={`${idPrefix}-type-suggestions`}
          placeholder="e.g. Council, Guild, Cult" onChange={e => onChange('org_type', e.target.value)} />
        <datalist id={`${idPrefix}-type-suggestions`}>
          {TYPE_SUGGESTIONS.map(t => <option key={t} value={t} />)}
        </datalist>
      </div>
      <div className="space-y-1.5">
        <Label>Status</Label>
        <Select value={status || NO_STATUS} onValueChange={v => onChange('status', v === NO_STATUS ? '' : v)}>
          <SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_STATUS}>Not set</SelectItem>
            {Object.entries(STATUSES).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
