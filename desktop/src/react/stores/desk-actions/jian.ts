import { useStore } from '../index';
    import { hanaFetch } from '../../hooks/use-hana-fetch';
    import { hasServerConnection } from '../../services/server-connection';
    import {
      activeDeskMountId,
      addSelectedDeskAgentParam,
      selectedDeskAgentBody,
    } from './context';

/* eslint-disable @typescript-eslint/no-explicit-any -- Zustand callbacks and server payloads */

export async function loadJianContent(): Promise<void> {
  const s = useStore.getState();
  if (!hasServerConnection(s)) return;
  try {
    const params = new URLSearchParams();
    const mountId = activeDeskMountId(s);
    if (mountId) {
      params.set('mountId', mountId);
      params.set('name', 'jian.md');
    } else if (s.deskBasePath) {
      params.set('dir', s.deskBasePath);
      addSelectedDeskAgentParam(params, s);
    } else {
      addSelectedDeskAgentParam(params, s);
    }
    const qs = params.toString() ? `?${params}` : '';
    const res = await hanaFetch(`${mountId ? '/api/workbench/content' : '/api/desk/jian'}${qs}`);
    if (mountId) {
      if (res.status === 404) {
        useStore.getState().setDeskJianContent(null);
        return;
      }
      if (!res.ok) throw new Error(`jian.md load failed: ${res.status}`);
      useStore.getState().setDeskJianContent(await res.text() || null);
      return;
    }
    const data = await res.json();
    useStore.getState().setDeskJianContent(data.content || null);
  } catch (err) {
    console.error('[jian] load jian.md failed:', err);
    useStore.getState().setDeskJianContent(null);
  }
}

export async function saveJianContent(content?: string): Promise<void> {
  const s = useStore.getState();
  if (!hasServerConnection(s)) return;
  const text = content ?? s.deskJianContent ?? '';
  try {
    const mountId = activeDeskMountId(s);
    await hanaFetch(mountId ? '/api/workbench/actions' : '/api/desk/jian', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mountId
        ? { action: 'writeText', mountId, subdir: '', name: 'jian.md', content: text }
        : { ...selectedDeskAgentBody(s), dir: s.deskBasePath || undefined, subdir: '', content: text }),
    });
    useStore.getState().setDeskJianContent(text || null);
    const st2 = useStore.getState();
    const params = new URLSearchParams();
    const activeMountId = activeDeskMountId(st2);
    if (activeMountId) {
      params.set('mountId', activeMountId);
    } else if (st2.deskBasePath) {
      params.set('dir', st2.deskBasePath);
      addSelectedDeskAgentParam(params, st2);
    }
    const qs = params.toString() ? `?${params}` : '';
    const res2 = await hanaFetch(`${activeMountId ? '/api/workbench/files' : '/api/desk/files'}${qs}`);
    const data2 = await res2.json();
    const st = useStore.getState();
    st.setDeskFiles(data2.files || []);
    st.setDeskTreeFiles('', data2.files || []);
  } catch (err) {
    console.error('[jian] save jian.md failed:', err);
  }
}
