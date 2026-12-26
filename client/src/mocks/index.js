import auth from './auth.js';
import publicMocks from './public.js';
import farmer from './farmer.js';
import operator from './operator.js';
import settings from './settings.js';
import dashboard from './dashboard.js';
import crm from './crm.js';
import bookings from './bookings.js';
import machines from './machines.js';
import schedule from './schedule.js';
import tools from './tools.js';
import billing from './billing.js';
import repairs from './repairs.js';
import insights from './insights.js';

const routes = [
  ...auth,
  ...publicMocks,
  ...farmer,
  ...operator,
  ...settings,
  ...dashboard,
  ...crm,
  ...bookings,
  ...machines,
  ...schedule,
  ...tools,
  ...billing,
  ...repairs,
  ...insights,
];

function matchPattern(pattern, pathname) {
  const patParts = pattern.split('/').filter(Boolean);
  const pathParts = pathname.split('/').filter(Boolean);
  if (patParts.length !== pathParts.length) return null;

  const params = {};
  for (let i = 0; i < patParts.length; i++) {
    const p = patParts[i];
    const v = pathParts[i];
    if (p.startsWith(':')) {
      params[p.slice(1)] = decodeURIComponent(v);
    } else if (p !== v) {
      return null;
    }
  }
  return params;
}

function parseQuery(search) {
  const query = {};
  if (!search) return query;
  const sp = new URLSearchParams(search);
  for (const [k, v] of sp.entries()) {
    query[k] = v;
  }
  return query;
}

function delay(ms = 120) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function handleMockRequest(method, pathWithQuery, body) {
  await delay(100);
  const [pathname, search = ''] = pathWithQuery.split('?');
  const query = parseQuery(search);

  for (const [routeMethod, pattern, handler] of routes) {
    if (routeMethod.toUpperCase() !== method.toUpperCase()) continue;
    const params = matchPattern(pattern, pathname);
    if (params !== null) {
      return handler({ params, query, body });
    }
  }

  throw { status: 404, message: `Mock route not found: ${method} ${pathname}` };
}
