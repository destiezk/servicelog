async function request(path, options = {}) {
  const opts = {
    credentials: 'same-origin',
    ...options
  };
  if (opts.body && !(opts.body instanceof FormData) && typeof opts.body === 'object') {
    opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    opts.body = JSON.stringify(opts.body);
  }

  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Hiba (${res.status})`);
  }
  return data;
}

export const api = {
  // Auth
  authStatus: () => request('/api/auth/status'),
  register: (body) => request('/api/auth/register', { method: 'POST', body }),
  login: (body) => request('/api/auth/login', { method: 'POST', body }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  seedDemo: () => request('/api/auth/demo-seed', { method: 'POST' }),

  // Vehicles
  getVehicles: () => request('/api/vehicles'),
  createVehicle: (body) => request('/api/vehicles', { method: 'POST', body }),
  updateVehicle: (id, body) => request(`/api/vehicles/${id}`, { method: 'PUT', body }),
  updateOdometer: (id, current_odometer) =>
    request(`/api/vehicles/${id}/odometer`, { method: 'PATCH', body: { current_odometer } }),
  deleteVehicle: (id) => request(`/api/vehicles/${id}`, { method: 'DELETE' }),
  updateShareToken: (id, body) => request(`/api/vehicles/${id}/share-token`, { method: 'POST', body }),
  getVehicleShares: (id) => request(`/api/vehicles/${id}/shares`),
  addVehicleShare: (id, body) => request(`/api/vehicles/${id}/shares`, { method: 'POST', body }),
  removeVehicleShare: (id, shareId) => request(`/api/vehicles/${id}/shares/${shareId}`, { method: 'DELETE' }),

  // Stats & Telemetry
  getStats: (id) => request(`/api/vehicles/${id}/stats`),
  getTelemetry: (id) => request(`/api/vehicles/${id}/telemetry`),
  getFuelPrices: (refresh = false) => request(`/api/fuel-prices${refresh ? '?refresh=1' : ''}`),

  // Services
  getServices: (id) => request(`/api/vehicles/${id}/services`),
  createService: (id, formData) => request(`/api/vehicles/${id}/services`, { method: 'POST', body: formData }),
  updateService: (id, recordId, formData) =>
    request(`/api/vehicles/${id}/services/${recordId}`, { method: 'PUT', body: formData }),
  deleteService: (id, recordId) => request(`/api/vehicles/${id}/services/${recordId}`, { method: 'DELETE' }),
  deleteAttachment: (attId) => request(`/api/attachments/${attId}`, { method: 'DELETE' }),

  // Fuel
  getFuel: (id) => request(`/api/vehicles/${id}/fuel`),
  createFuel: (id, body) => request(`/api/vehicles/${id}/fuel`, { method: 'POST', body }),
  updateFuel: (id, logId, body) => request(`/api/vehicles/${id}/fuel/${logId}`, { method: 'PUT', body }),
  deleteFuel: (id, logId) => request(`/api/vehicles/${id}/fuel/${logId}`, { method: 'DELETE' }),

  // Reminders
  getReminders: (id) => request(`/api/vehicles/${id}/reminders`),
  createReminder: (id, body) => request(`/api/vehicles/${id}/reminders`, { method: 'POST', body }),
  updateReminder: (id, remId, body) => request(`/api/vehicles/${id}/reminders/${remId}`, { method: 'PUT', body }),
  completeReminder: (id, remId, body = {}) =>
    request(`/api/vehicles/${id}/reminders/${remId}/complete`, { method: 'POST', body }),
  deleteReminder: (id, remId) => request(`/api/vehicles/${id}/reminders/${remId}`, { method: 'DELETE' }),

  // Public share & Settings
  getPublicShare: (token) => request(`/api/public/share/${encodeURIComponent(token)}`),
  getSettings: () => request('/api/settings'),
  updateSettings: (body) => request('/api/settings', { method: 'PUT', body }),
  testNotification: () => request('/api/settings/test-notification', { method: 'POST' })
};
