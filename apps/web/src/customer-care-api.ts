import { complaintListSchema, complaintViewSchema } from '@yascai/shared';
import { request } from './api';

async function json<T>(path: string, init: RequestInit, parser: (value: unknown) => T): Promise<T> {
  const response = await request(path, init);
  return parser(await response.json());
}

export async function getComplaints() {
  const response = await request('/api/customer-care/complaints');
  return complaintListSchema.parse(await response.json());
}

export async function getComplaint(id: string) {
  const response = await request('/api/customer-care/complaints/' + id);
  return complaintViewSchema.parse(await response.json());
}

export async function createComplaint(input: unknown, csrfToken: string) {
  return json('/api/customer-care/complaints', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) }, complaintViewSchema.parse);
}

export async function triageComplaint(id: string, input: unknown, csrfToken: string) {
  return json('/api/customer-care/complaints/' + id + '/triage', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) }, complaintViewSchema.parse);
}

export async function createReturn(id: string, input: unknown, csrfToken: string) {
  return json('/api/customer-care/returns', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify({ ...input as object, complaintId: id }) }, complaintViewSchema.parse);
}

export async function receiveReturn(id: string, input: unknown, csrfToken: string) {
  return json('/api/customer-care/returns/' + id + '/receive', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) }, complaintViewSchema.parse);
}
