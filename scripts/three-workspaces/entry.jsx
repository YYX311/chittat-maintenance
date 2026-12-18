import React, { useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Workspace from '../../src/Workspace.jsx';
import ResearchPanel from '../../app/research/research-panel.tsx';
import { resetWorkspaceCache } from '../../src/server-api.js';
import { setSessionToken, setWorkspaceRole } from '../../src/session-fetch.js';
import '../../src/styles.css';
import './preview.css';
import { getPreviewRole, selectPreviewRole } from './route.js';
import { installPreviewApi } from './sample-api.js';

const roles = [['worker', '維修人員'], ['office', '維修部'], ['research', '研究工作台']];
installPreviewApi();
const initialRole = getPreviewRole();
if (!window.location.hash.includes('preview=')) selectPreviewRole(initialRole);
setSessionToken('offline-preview');

function Preview() {
  const [role, setRole] = useState(initialRole);
  const [revision, setRevision] = useState(0);
  useLayoutEffect(() => {
    const sync = () => switchRole(getPreviewRole());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  function switchRole(next) {
    resetWorkspaceCache();
    selectPreviewRole(next);
    setWorkspaceRole(null);
    setSessionToken('offline-preview');
    setRole(next);
    setRevision(current => current + 1);
    window.scrollTo(0, 0);
  }

  return <>
    <header className="preview-toolbar">
      <div className="preview-note">
        <strong>三端介面預覽</strong>
        <span title="正式 PDF 與 Excel 匯入請在業務系統操作">離線示例 · 修改於重新整理後重置</span>
      </div>
      <nav aria-label="切換預覽工作台">
        {roles.map(([key, label]) => <button type="button" key={key}
          aria-current={role === key ? 'page' : undefined}
          onClick={() => switchRole(key)}>{label}</button>)}
      </nav>
    </header>
    <div className="preview-app" key={role + revision}>
      {role === 'research' ? <ResearchPanel /> : <Workspace />}
    </div>
  </>;
}

createRoot(document.querySelector('#root')).render(<Preview />);
