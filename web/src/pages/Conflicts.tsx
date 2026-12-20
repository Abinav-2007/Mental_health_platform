import { useState } from 'react';
import { useSession, useSyncState } from '../session';
import { Alert, Card, Empty, Page } from '../ui';
import { ApiError } from '../api';

function Render({ kind, data }: { kind: string; data: any }) {
  if (!data) return <p className="muted">(deleted)</p>;
  if (data.__delete) return <p><strong>Delete this item</strong></p>;
  if (kind === 'journal') return <><p><strong>{data.title || 'Untitled'}</strong></p><p className="pre">{data.body}</p></>;
  if (kind === 'checkin') return <p>{data.day}: mood {data.mood}, energy {data.energy}, stress {data.stress}, anxiety {data.anxiety}, motivation {data.motivation}{data.note ? ` · "${data.note}"` : ''}</p>;
  return <pre className="pre small">{JSON.stringify(data, null, 2)}</pre>;
}

export function ConflictsPage() {
  const { sync } = useSession();
  const st = useSyncState();
  const [err, setErr] = useState('');
  const resolve = async (id: string, choice: 'mine' | 'server') => {
    setErr('');
    try { await sync!.resolve(id, choice); } catch (e) { setErr((e as ApiError).message); }
  };
  return (
    <Page title="Choose which version to keep">
      <p className="muted">These items were changed on two devices before they could sync. Nothing was thrown away: both versions are kept until you choose.</p>
      {err && <Alert kind="error">{err}</Alert>}
      {!st?.conflicts.length ? <Empty><p>No conflicts. Everything is in sync.</p></Empty> : st.conflicts.map((c) => (
        <Card key={c.id} title={`${c.kind.replace('_', ' ')}: ${c.reason === 'deleted_elsewhere' ? 'deleted on another device' : 'edited on two devices'}`}>
          <div className="grid2">
            <div className="version"><h3>Saved on the server</h3><Render kind={c.kind} data={c.server_data} /></div>
            <div className="version"><h3>From the other device</h3><Render kind={c.kind} data={c.data} /></div>
          </div>
          <div className="row">
            <button className="btn btn-primary" onClick={() => void resolve(c.id, 'server')}>Keep server version</button>
            <button className="btn" onClick={() => void resolve(c.id, 'mine')}>{c.reason === 'deleted_elsewhere' ? 'Restore the other device\'s version' : c.data?.__delete ? 'Delete it' : 'Keep the other device\'s version'}</button>
          </div>
        </Card>
      ))}
    </Page>
  );
}
