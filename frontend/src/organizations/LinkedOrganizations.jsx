import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EyeOff, Landmark, Plus, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import SearchSelect from '@/shared/components/SearchSelect';
import NothingToLink from '@/shared/components/NothingToLink';
import anchorService from '@/shared/anchorService';
import { useContentScope } from '@/shared/contentScope';
import organizationService, { mapEmblemUrl } from './organizationService';

/**
 * The organizations linked to a location or an event, on that piece's own page (docs/systems/organizations.md): the
 * same links as on the organization's Locations and Timeline tabs. The server already left out what this reader may
 * not see.
 *
 * Props: contentType 'location' | 'timeline_event'; contentId; rows (organizationService.getLinkedOrganizations) and
 * onChange(rows); canManage — the GM, outside Player View: link and unlink from here.
 */
export function OrganizationLinks({ contentType, contentId, rows, onChange, canManage = false }) {
  const { scope, basePath } = useContentScope();
  const [choices, setChoices] = useState(null);
  const [organizationId, setOrganizationId] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!canManage) return undefined;
    let cancelled = false;
    organizationService.getOrganizations(scope)
      .then(loaded => { if (!cancelled) setChoices(loaded); })
      .catch(() => { if (!cancelled) setError('Failed to load the organizations'); });
    return () => { cancelled = true; };
  }, [scope, canManage]);

  const linked = new Set(rows.map(r => r.organization.id));
  const free = (choices ?? []).filter(o => !linked.has(o.id));

  const change = async (call) => {
    setBusy(true);
    setError('');
    try {
      await call();
      onChange(await organizationService.getLinkedOrganizations(scope, contentType, contentId));
      setOrganizationId('');
      setDescription('');
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Failed to save the link');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2" data-testid="linked-organizations">
      {rows.length === 0 && <p className="text-xs text-muted-foreground">No organizations linked.</p>}
      {rows.map(({ id, description: how, is_shared, organization: org }) => (
        <div key={id} className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/20 p-3">
          {org.image_path
            ? <img src={mapEmblemUrl(org.image_path)} alt="" className="h-10 w-10 rounded object-cover shrink-0" />
            : <span className="h-10 w-10 rounded bg-muted flex items-center justify-center shrink-0">
                <Landmark className="h-5 w-5 text-muted-foreground" />
              </span>}
          <div className="flex-1 basis-40 min-w-0">
            <Link to={`${basePath}/organizations/${org.id}`} className="font-medium text-sm hover:underline break-words">
              {org.name}
            </Link>
            {org.org_type && <p className="text-xs text-muted-foreground">{org.org_type}</p>}
            {how && <p className="text-xs text-muted-foreground italic break-words">{how}</p>}
          </div>
          {is_shared === false && (
            <Badge variant="outline" className="text-xs gap-1 shrink-0"><EyeOff className="w-3 h-3" /> Not shared</Badge>
          )}
          {canManage && (
            <Button size="icon" variant="ghost" className="h-7 w-7 hover:text-destructive" disabled={busy}
              aria-label={`Unlink ${org.name}`} title="Remove the link"
              onClick={() => change(() => anchorService.unlink('organization', org.id, contentType, id))}>
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      ))}
      {canManage && choices && free.length === 0 && (
        <NothingToLink what="organizations" to={`${basePath}/organizations`} anyLinked={rows.length > 0} />
      )}
      {canManage && free.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <div className="flex-1 min-w-40">
            <SearchSelect value={organizationId} onValueChange={setOrganizationId} className="h-8 text-xs"
              aria-label="Organization" placeholder="Link an organization…"
              options={free.map(o => ({ value: String(o.id), label: o.name, hint: o.org_type || undefined }))} />
          </div>
          <Input className="h-8 text-xs w-40" placeholder="How it is linked" aria-label="How the organization is linked"
            value={description} onChange={e => setDescription(e.target.value)} />
          <Button size="sm" className="h-8" disabled={busy || !organizationId} aria-label="Link organization"
            onClick={() => change(() => anchorService.linkExisting(
              'organization', Number(organizationId), contentType, Number(contentId), description.trim()))}>
            <Plus className="w-3 h-3" />
          </Button>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/**
 * The same list under its own heading, loading itself: an opened event. With none, only the GM (canManage) sees it.
 * The GM's Player View (not canManage) leaves out organizations shared with no one, as from a player.
 */
export default function LinkedOrganizations({ contentType, contentId, canManage = false }) {
  const { scope } = useContentScope();
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    setFailed(false);
    organizationService.getLinkedOrganizations(scope, contentType, contentId)
      .then(loaded => { if (!cancelled) setRows(loaded); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [scope, contentType, contentId]);

  if (failed) return <p role="alert" className="text-xs text-destructive">Failed to load the organizations</p>;
  // A real player gets no is_shared (null): only an explicit false is hidden.
  const shown = canManage ? rows : rows?.filter(r => r.is_shared !== false);
  if (!shown || (!canManage && shown.length === 0)) return null;
  return (
    <div>
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Organizations</p>
      <OrganizationLinks contentType={contentType} contentId={contentId} rows={shown} onChange={setRows}
        canManage={canManage} />
    </div>
  );
}
