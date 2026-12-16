import { salesHrSnapshotSchema } from '@yascai/shared';
import { request } from './api';

async function json(path: string, init: RequestInit) {
  const response = await request(path, init);
  return response.json();
}

export async function getSalesHrSnapshot() {
  const response = await request('/api/sales-hr/snapshot');
  return salesHrSnapshotSchema.parse(await response.json());
}

export function createQuotation(input: unknown, csrfToken: string) {
  return json('/api/sales-hr/quotations', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) });
}

export function decideQuotation(id: string, input: unknown, csrfToken: string) {
  return json('/api/sales-hr/quotations/' + id + '/decision', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) });
}

export function reviseQuotation(id: string, input: unknown, csrfToken: string) {
  return json('/api/sales-hr/quotations/' + id + '/revisions', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) });
}

export function recordNegotiation(id: string, input: unknown, csrfToken: string) {
  return json('/api/sales-hr/quotations/' + id + '/negotiations', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) });
}

export function convertQuotation(id: string, input: unknown, csrfToken: string) {
  return json('/api/sales-hr/quotations/' + id + '/convert', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) });
}

export function signContract(id: string, input: unknown, csrfToken: string) {
  return json('/api/sales-hr/contracts/' + id + '/sign', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) });
}

export function amendContract(id: string, input: unknown, csrfToken: string) {
  return json('/api/sales-hr/contracts/' + id + '/amendments', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) });
}

export function approveCredit(input: unknown, csrfToken: string) {
  return json('/api/sales-hr/credit-profiles', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) });
}

export function createCollectionPromise(input: unknown, csrfToken: string) {
  return json('/api/sales-hr/collection-promises', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) });
}

export function createPayrollRun(input: unknown, csrfToken: string) {
  return json('/api/sales-hr/payroll-runs', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) });
}

export function decidePayrollRun(id: string, input: unknown, csrfToken: string) {
  return json('/api/sales-hr/payroll-runs/' + id + '/decision', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) });
}
