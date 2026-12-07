import { maintenanceDashboardSchema, maintenanceOptionsSchema } from '@yascai/shared';
import { request } from './api';

async function json<T>(path: string, init: RequestInit, parser: (value: unknown) => T): Promise<T> {
  const response = await request(path, init);
  return parser(await response.json());
}

export async function getMaintenanceOptions() {
  const response = await request('/api/maintenance/options');
  return maintenanceOptionsSchema.parse(await response.json());
}

export async function getMaintenanceDashboard() {
  const response = await request('/api/maintenance/dashboard');
  return maintenanceDashboardSchema.parse(await response.json());
}

export async function createEquipment(input: unknown, csrfToken: string) {
  return json('/api/maintenance/equipment', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) }, value => value);
}

export async function createMaintenancePlan(input: unknown, csrfToken: string) {
  return json('/api/maintenance/plans', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) }, value => value);
}

export async function createWorkOrder(input: unknown, csrfToken: string) {
  return json('/api/maintenance/work-orders', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) }, value => value);
}

export async function maintenanceWorkOrderAction(id: string, input: unknown, csrfToken: string) {
  return json('/api/maintenance/work-orders/' + id + '/action', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) }, value => value);
}

export async function issueMaintenanceSparePart(id: string, input: unknown, csrfToken: string) {
  return json('/api/maintenance/work-orders/' + id + '/spare-parts', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify(input) }, value => value);
}
