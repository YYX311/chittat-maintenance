import { emptyWorkspace, makeRecord, today, uid } from '../../src/workspace-model.js';
import { defaultResearchConfig } from '../../lib/research-events';
import { dateRange } from '../../lib/handover-coding';
import { getPreviewRole } from './route.js';

const day = today();
const worker = { id: 'sample-worker', role: 'worker', name: '示例師傅', email: 'worker@example.invalid', phone: '—' };
const office = { id: 'sample-office', role: 'office', name: '示例覆核員', email: 'office@example.invalid', phone: '—' };
const project = { id: 'sample-project', name: '示例屋苑', property: '示例屋苑', code: 'DEMO-A', active: true };

function sampleRecord(n, address, status, source = 'worker') {
  const account = source === 'worker' ? worker : office;
  const record = {
    ...makeRecord(source), id: 'sample-case-' + n, date: day, status, address,
    owner: account.email, technician: account.name, customer: '示例物業管理處',
    contact: '示例聯絡人', occupant: '不適用', phone: '00000000', tower: 'A', floor: '3', flat: '02',
    startedAt: day, completedAt: day, timeConfirmed: { startedAt: true, completedAt: true },
    projectId: project.id, projectCode: project.code, projectName: project.name,
    items: [{ id: 'sample-item-' + n, preset: 0, brand: '示例品牌', model: 'DEMO-01', qty: 1, price: 1200, priceConfirmed: true }],
    notes: '已完成檢查，待核對現場記錄。', serviceNo: 'CT-MNA-' + String(n).padStart(4, '0'),
    serverVersion: 0,
  };
  if (status === 'needsInfo') record.feedback = [{
    id: 'sample-feedback', field: 'notes', text: '請補充室外機檢查結果。', resolved: false, addressed: false,
  }];
  if (status === 'approved') confirm(record);
  return record;
}

function confirm(record) {
  record.status = 'approved';
  record.ref ||= 'CT-MNA' + day.slice(2, 4) + '-Q-' + record.serviceNo.slice(-3);
  record.invoiceRef = record.ref.replace('-Q-', '-I-');
  record.approvedAt = new Date().toISOString();
  const { approvedSnapshot, approvalHistory, ...snapshot } = record;
  record.approvedSnapshot = snapshot;
  record.approvalHistory = [...(approvalHistory || []), { rev: record.rev, at: record.approvedAt, snapshot }];
}

function sampleEpisodes() {
  return Array.from({ length: 12 }, (_, i) => ({
    id: 'sample-episode-' + i, caseId: 'sample-study-case-' + i, round: 1,
    worker: 'W0' + (1 + i % 4), reviewer: 'O01',
    date: new Date(Date.parse(day) - (i % 4) * 86400000).toISOString().slice(0, 10),
    phase: 'mrt', arm: i % 2 ? 'check' : 'control', checkFlags: 1, checkAccepted: i % 2 === 1,
    fillActiveMin: 4 + i % 6, validationBlocks: i % 3, fieldRefills: i % 4, offlineEvents: i % 2,
    stepRevisits: i % 3, photoCount: i % 2, itemCount: 1 + i % 3, taskSeqToday: 1 + i % 6,
    hoursOnShift: null, effort: 2 + i % 6, fatigue: 1 + i % 5, returned: i % 4 === 0,
    returnReason: i % 4 === 0 ? 'description' : null, returnFields: i % 4 === 0 ? ['notes'] : [],
    fieldsCorrected: i % 3, correctedFields: i % 3 ? ['model'] : [],
    reviewWaitMin: 12 + i, reviewActiveMin: 2 + i % 4, reworkMin: i % 4 === 0 ? 7 : null,
    cycleMin: 20 + i, officeDocMin: 3 + i % 4,
  }));
}

function filterIndex(records, params) {
  const query = params.get('query')?.trim().toLowerCase();
  const reference = params.get('reference')?.trim().toLowerCase();
  const source = params.get('source');
  const state = params.get('state');
  const matches = records.filter(r => !r.deletedAt && r.approvedSnapshot).map(r => ({
    ...r.approvedSnapshot, pendingRevision: r.status === 'revision',
  })).filter(r =>
    (!query || JSON.stringify(r).toLowerCase().includes(query)) &&
    (!reference || [r.ref, r.invoiceRef, r.serviceNo].join(' ').toLowerCase().includes(reference)) &&
    (!source || source === 'all' || source === r.source) &&
    (!state || (state === 'revision' ? r.rev > 0 : state === r.status)) &&
    (!params.get('year') || r.date.startsWith(params.get('year'))) &&
    (!params.get('project') || r.projectCode === params.get('project')) &&
    (!params.get('from') || r.date >= params.get('from')) &&
    (!params.get('to') || r.date <= params.get('to'))
  );
  const pageSize = Number(params.get('pageSize')) || 6;
  const page = Math.min(Number(params.get('page')) || 1, Math.max(1, Math.ceil(matches.length / pageSize)));
  return { data: matches.slice((page - 1) * pageSize, page * pageSize), total: matches.length, page, pageSize };
}

export function installPreviewApi() {
  const records = [
    sampleRecord(1, '示例屋苑 · 室外機檢查', 'needsInfo'),
    sampleRecord(2, '示例商場 · 冷氣巡檢', 'submitted'),
    sampleRecord(3, '示例大廈 · 設備保養', 'editing'),
    sampleRecord(4, '示例中心 · 定期保養', 'approved'),
    sampleRecord(5, '示例會所 · 冷氣報價', 'draft', 'office'),
  ];
  const projects = [project];
  const themes = new Map();
  const assets = new Map();
  let sequence = 5;
  const json = (value, status = 200) => Response.json(value, { status });
  const denied = () => json({ error: 'offline-preview-unavailable' }, 422);
  const save = record => {
    record.serverVersion = (record.serverVersion ?? -1) + 1;
    record.localOnly = false;
    record.updatedAt = new Date().toISOString();
    return json(record);
  };

  // The standalone preview has no network fallback. All sample changes are in memory.
  window.fetch = async (input, options = {}) => {
    options.signal?.throwIfAborted();
    const url = new URL(typeof input === 'string' ? input : input.url, 'https://offline.invalid/');
    const path = url.pathname, params = url.searchParams, method = options.method || 'GET';
    if (url.origin !== 'https://offline.invalid' || !path.startsWith('/api/')) return denied();
    const body = typeof options.body === 'string' ? JSON.parse(options.body) : {};
    const role = getPreviewRole();
    const staff = role === 'worker' ? worker : office;
    if (path === '/api/me') return json({ ...staff, canResearch: role === 'research' });
    if (path === '/api/auth/sign-out') return json({ success: true });
    if (path === '/api/workspace') return json({
      ...emptyWorkspace(), records: records.filter(r => role === 'office' ? r.status !== 'editing' : r.source === 'worker'),
      projects: role === 'office' ? projects : [],
    });
    if (path === '/api/index') return json(filterIndex(records, params));
    if (path === '/api/cases' && method === 'POST') {
      const record = { ...makeRecord(role), ...body, id: body.clientId || uid(), source: role, owner: staff.email,
        technician: staff.name, serviceNo: 'CT-MNA-' + String(++sequence).padStart(4, '0'), serverVersion: -1 };
      records.unshift(record);
      return save(record);
    }
    if (path === '/api/projects' && method === 'POST') {
      const next = { ...body, id: uid(), active: true };
      projects.push(next);
      return json(next);
    }
    if (path === '/api/projects') {
      const selected = projects.find(p => p.id === body.id);
      if (!selected) return denied();
      Object.assign(selected, method === 'DELETE' ? { active: false } : { code: body.code });
      return json(selected);
    }
    if (path.startsWith('/api/assets/')) {
      const asset = assets.get(decodeURIComponent(path.slice('/api/assets/'.length)));
      return asset ? new Response(asset, { headers: { 'Content-Type': asset.type } }) : denied();
    }
    const match = /^\/api\/cases\/([^/]+)(?:\/(actions|assets))?$/.exec(path);
    if (match) {
      const record = records.find(r => r.id === decodeURIComponent(match[1]));
      if (!record) return json({ error: 'not-found' }, 404);
      if (match[2] === 'assets') {
        const file = options.body?.get('file');
        if (!file) return denied();
        const key = uid();
        assets.set(key, file);
        return json({ key, url: '/api/assets/' + key });
      }
      if (match[2] === 'actions') {
        const detail = body.payload || {};
        switch (body.action) {
          case 'submit':
            record.status = 'submitted';
            record.feedback = record.feedback.map(f => ({ ...f, resolved: true }));
            break;
          case 'withdraw': record.status = 'editing'; break;
          case 'return':
            record.status = 'needsInfo';
            record.feedback.push({ ...detail, id: uid(), resolved: false, addressed: false });
            break;
          case 'review': record.status = 'draft'; break;
          case 'delete-draft': record.deletedAt = new Date().toISOString(); break;
          case 'restore-draft': delete record.deletedAt; break;
          case 'start-revision': record.status = 'revision'; record.rev++; break;
          case 'discard-revision': Object.assign(record, record.approvedSnapshot); break;
          case 'confirm': confirm(record); break;
          default: return denied();
        }
        return save(record);
      }
      return method === 'PATCH' ? save(Object.assign(record, body)) : json(record);
    }
    if (path.startsWith('/api/trash/') && method === 'POST') {
      for (const item of body.items || []) {
        const position = records.findIndex(r => r.id === item.id);
        if (position < 0) continue;
        if (path.endsWith('/restore')) delete records[position].deletedAt;
        else if (path.endsWith('/permanent-delete')) records.splice(position, 1);
        else records[position].deletedAt = new Date().toISOString();
      }
      return json({ changed: body.items?.length ?? 0 });
    }
    if (path === '/api/research/handover' || path === '/api/research/v2/dataset') {
      return researchResponse(path, method, params, body, themes, json);
    }
    if (path === '/api/research/v2/probe') return json({ joined: false });
    if (path === '/api/research/runtime') return new Response(null, { status: 204 });
    return denied();
  };
}

function researchResponse(path, method, params, body, themes, json) {
  if (method === 'POST') {
    themes.set(body.id, body.theme);
    return json({ ok: true });
  }
  let scope;
  try {
    const [from, to] = dateRange(params.get('from'), params.get('to'));
    scope = { from, to };
  } catch { return json({ error: 'invalid-date-range' }, 400); }
  const episodes = params.get('excludeTest') === '1' ? [] :
    sampleEpisodes().filter(e => e.date >= scope.from && e.date <= scope.to);
  const returned = episodes.filter(e => e.returned);
  if (path.endsWith('/dataset')) return json({
    study: { id: 'offline-sample', name: '離線示例', startedAt: scope.from, config: { ...defaultResearchConfig, phase: 'mrt' } },
    participants: { workers: new Set(episodes.map(e => e.worker)).size, office: episodes.length ? 1 : 0, consented: null, invited: null },
    scope, episodes, events: [{ name: 'case.submitted', count: episodes.length, lastAt: null }],
    survey: { shown: episodes.length, answered: episodes.length },
  });
  const daily = [...new Set(episodes.map(e => e.date))].sort().flatMap(date => {
    const count = episodes.filter(e => e.date === date).length;
    const returns = returned.filter(e => e.date === date).length;
    return [{ day: date, action: 'submit', count }, { day: date, action: 'review', count },
      { day: date, action: 'return', count: returns }, { day: date, action: 'confirm', count: count - returns }];
  });
  const returns = returned.map(e => ({
    id: e.id, at: e.date + 'T04:00:00Z', field: 'notes', reason: e.returnReason, theme: themes.get(e.id) || null,
  }));
  const codes = [...new Set(returns.map(row => row.theme))].map(theme => ({ theme, count: returns.filter(row => row.theme === theme).length }));
  return json({ daily, returns, codes });
}
