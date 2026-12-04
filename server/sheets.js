// Google Sheets export via a service account (no googleapis dependency). Needs GOOGLE_SERVICE_ACCOUNT_JSON.
import crypto from 'node:crypto';
import { ApiError } from './util.js';

function creds() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new ApiError(400, 'Google Sheets export is not set up yet. Add GOOGLE_SERVICE_ACCOUNT_JSON in the environment variables, or use the Excel download.', { code: 'no_sheets' });
  try {
    const c = JSON.parse(raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
    return { email: c.client_email, key: String(c.private_key).replace(/\\n/g, '\n') };
  } catch {
    throw new ApiError(500, 'GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON');
  }
}

async function token(c) {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b({ alg: 'RS256', typ: 'JWT' })}.${b({ iss: c.email, scope: 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3000 })}`;
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(c.key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
  });
  const j = await r.json();
  if (!j.access_token) throw new ApiError(502, 'Google rejected the service account: ' + (j.error_description || j.error || r.status));
  return j.access_token;
}

export async function createSheet(title, sheets, shareWith) {
  const c = creds();
  const tk = await token(c);
  const H = { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' };
  const call = async (url, body) => {
    const r = await fetch(url, { method: 'POST', headers: H, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(502, 'Google Sheets error: ' + (j.error?.message || r.status));
    return j;
  };
  const created = await call('https://sheets.googleapis.com/v4/spreadsheets', {
    properties: { title }, sheets: sheets.map((s, i) => ({ properties: { sheetId: i, title: s.name.slice(0, 99), gridProperties: { frozenRowCount: 1 } } })),
  });
  await call(`https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}/values:batchUpdate`, {
    valueInputOption: 'RAW',
    data: created.sheets.map((s, i) => ({ range: `'${s.properties.title.replace(/'/g, "''")}'!A1`, values: sheets[i].rows.map((r) => r.map((v) => v ?? '')) })),
  });
  await call(`https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}:batchUpdate`, {
    requests: sheets.map((_, i) => ({ repeatCell: {
      range: { sheetId: i, startRowIndex: 0, endRowIndex: 1 },
      cell: { userEnteredFormat: { backgroundColor: { red: 0.357, green: 0.239, blue: 0.961 }, textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } } } },
      fields: 'userEnteredFormat(backgroundColor,textFormat)' } })),
  });
  let shared = false;
  if (shareWith) {
    await call(`https://www.googleapis.com/drive/v3/files/${created.spreadsheetId}/permissions?sendNotificationEmail=false`, { type: 'user', role: 'writer', emailAddress: shareWith });
    shared = true;
  }
  return { url: created.spreadsheetUrl, shared, sharedWith: shared ? shareWith : null, serviceAccount: c.email };
}
