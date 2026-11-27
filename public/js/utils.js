export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function fmtFt(val) {
  const n = Math.round(Number(val || 0));
  return `${n.toLocaleString('hu-HU')} Ft`;
}

export function fmtKm(val) {
  const n = Math.round(Number(val || 0));
  return `${n.toLocaleString('hu-HU')} km`;
}

export function fmtNum(val, decimals = 1) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '–';
  return Number(val).toLocaleString('hu-HU', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

export function fmtDate(isoStr) {
  if (!isoStr) return '–';
  const parts = String(isoStr).slice(0, 10).split('-');
  if (parts.length !== 3) return isoStr;
  return `${parts[0]}. ${parts[1]}. ${parts[2]}.`;
}

export function fmtMonthShort(ym) {
  const names = ['jan', 'feb', 'már', 'ápr', 'máj', 'jún', 'júl', 'aug', 'sze', 'okt', 'nov', 'dec'];
  const idx = Number(String(ym).slice(5, 7)) - 1;
  return names[idx] || ym;
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export const SERVICE_CATEGORIES = {
  olajcsere: 'Olajcsere és szűrők',
  fek: 'Fékrendszer',
  gumi: 'Gumi / Futómű',
  vezerles: 'Vezérlés / Váltó',
  karbantartas: 'Időszakos karbantartás',
  javitas: 'Javítás / Alkatrész',
  muszaki: 'Műszaki vizsga / Hatósági',
  biztositas: 'Biztosítás / Adó / Matrica',
  karosszeria: 'Karosszéria / Kozmetika',
  elektromos: 'Elektromos / Akkumulátor',
  egyeb: 'Egyéb'
};

export const REMINDER_CATEGORIES = {
  muszaki: 'Műszaki vizsga',
  matrica: 'Autópálya e-matrica',
  biztositas: 'Kötelező biztosítás (KGFB)',
  casco: 'CASCO biztosítás',
  olajcsere: 'Olajcsere és szűrők',
  vezerles: 'Vezérléscsere',
  fek: 'Fék / Fékfolyadék',
  gumi: 'Gumicsere (téli/nyári)',
  karbantartas: 'Egyéb karbantartás'
};

export const FUEL_TYPES = {
  benzin: 'Benzin',
  dizel: 'Dízel',
  hibrid: 'Hibrid',
  elektromos: 'Elektromos (EV)',
  lpg: 'Benzin / LPG'
};

export const VEHICLE_TYPES = {
  auto: 'Személyautó',
  motor: 'Motorkerékpár',
  teher: 'Kishaszongépjármű'
};

export const CATEGORY_LABELS = {
  ...SERVICE_CATEGORIES,
  uzemanyag: 'Üzemanyag / Töltés'
};

export function renderLicensePlate(plate) {
  if (!plate) return '';
  return `
    <span class="hu-plate" title="Rendszám">
      <span class="hu-plate-eu">H</span>
      <span class="hu-plate-code">${esc(plate)}</span>
    </span>
  `;
}

export const ICONS = {
  overview: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>`,
  wrench: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`,
  fuel: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 22h12"/><path d="M4 9h10"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5"/></svg>`,
  bell: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`,
  file: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`,
  edit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
  paperclip: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>`,
  printer: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
  logout: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
  speed: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>`
};

/**
 * Responsive SVG Stacked Bar Chart for 12-month Service vs Fuel costs.
 */
export function renderMonthlyCostChart(monthlyCosts = []) {
  const maxVal = Math.max(10000, ...monthlyCosts.map((m) => m.total));
  const w = 640;
  const h = 210;
  const padL = 56;
  const padR = 14;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const colW = plotW / Math.max(1, monthlyCosts.length);
  const barW = Math.min(28, colW * 0.58);

  const gridLines = [0, 0.5, 1].map((ratio) => {
    const y = padT + plotH * (1 - ratio);
    const labelVal = Math.round((maxVal * ratio) / 1000);
    return `
      <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="${ratio === 0 ? '' : '3 3'}"/>
      <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10.5" font-family="var(--font-mono)">${labelVal > 0 ? `${labelVal}e` : '0'}</text>
    `;
  }).join('');

  const bars = monthlyCosts.map((m, idx) => {
    const cx = padL + colW * idx + colW / 2;
    const x = cx - barW / 2;
    const fuelH = (m.fuel / maxVal) * plotH;
    const svcH = (m.service / maxVal) * plotH;
    const fuelY = padT + plotH - fuelH;
    const svcY = fuelY - svcH;
    const tip = `${m.month}: Szerviz ${fmtFt(m.service)} | Üzemanyag ${fmtFt(m.fuel)}`;

    return `
      <g>
        <title>${esc(tip)}</title>
        ${fuelH > 0 ? `<rect x="${x}" y="${fuelY}" width="${barW}" height="${fuelH}" rx="3" fill="var(--text)" opacity="0.72"/>` : ''}
        ${svcH > 0 ? `<rect x="${x}" y="${svcY}" width="${barW}" height="${svcH}" rx="3" fill="var(--accent)"/>` : ''}
        <text x="${cx}" y="${h - 9}" text-anchor="middle" fill="var(--text-muted)" font-size="10.5">${fmtMonthShort(m.month)}</text>
      </g>
    `;
  }).join('');

  return `
    <div class="chart-box">
      <svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Havi költségek grafikon">
        ${gridLines}
        ${bars}
      </svg>
    </div>
    <div class="chart-legend">
      <span><i class="legend-dot" style="background: var(--accent)"></i>Szerviz és alkatrész</span>
      <span><i class="legend-dot" style="background: var(--text); opacity: 0.72"></i>Üzemanyag / töltés</span>
      <span style="margin-left:auto; color: var(--text-muted); font-size:11.5px;">Értékek: ezer Ft</span>
    </div>
  `;
}

/**
 * Responsive SVG Line Chart for fuel/EV consumption trend.
 */
export function renderConsumptionChart(series = [], unit = 'l/100 km') {
  if (!series || series.length < 2) {
    return `<div class="empty-state" style="padding:26px 14px"><p style="margin:0">Legalább 2 teletankolás szükséges a fogyasztási görbe kirajzolásához.</p></div>`;
  }

  const vals = series.map((s) => s.consumption);
  const minV = Math.max(0, Math.floor((Math.min(...vals) - 0.6) * 10) / 10);
  const maxV = Math.ceil((Math.max(...vals) + 0.6) * 10) / 10;
  const span = Math.max(0.5, maxV - minV);
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;

  const w = 540;
  const h = 195;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const pts = series.map((s, i) => {
    const x = padL + (plotW * i) / (series.length - 1);
    const y = padT + plotH - ((s.consumption - minV) / span) * plotH;
    return { ...s, x, y };
  });

  const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaD = `${pathD} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
  const avgY = padT + plotH - ((avg - minV) / span) * plotH;

  return `
    <div class="chart-box">
      <svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Fogyasztási trend">
        <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="var(--border)" stroke-dasharray="3 3"/>
        <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="var(--border)"/>
        <line x1="${padL}" y1="${avgY.toFixed(1)}" x2="${w - padR}" y2="${avgY.toFixed(1)}" stroke="var(--ok)" stroke-dasharray="4 4" stroke-width="1.3"/>
        <text x="${padL - 7}" y="${padT + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10.5" font-family="var(--font-mono)">${fmtNum(maxV, 1)}</text>
        <text x="${padL - 7}" y="${padT + plotH + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10.5" font-family="var(--font-mono)">${fmtNum(minV, 1)}</text>
        <path d="${areaD}" fill="var(--accent)" opacity="0.1"/>
        <path d="${pathD}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
        ${pts.map((p) => `
          <g>
            <title>${fmtDate(p.date)} (${fmtKm(p.odometer)}): ${fmtNum(p.consumption, 2)} ${unit}</title>
            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="var(--surface)" stroke="var(--accent)" stroke-width="2.2"/>
          </g>
        `).join('')}
        <text x="${pts[0].x}" y="${h - 8}" fill="var(--text-muted)" font-size="10.5">${pts[0].date.slice(5)}</text>
        <text x="${pts[pts.length - 1].x}" y="${h - 8}" text-anchor="end" fill="var(--text-muted)" font-size="10.5">${pts[pts.length - 1].date.slice(5)}</text>
      </svg>
    </div>
    <div class="chart-legend">
      <span><i class="legend-dot" style="background: var(--accent)"></i>Mért fogyasztás (${esc(unit)})</span>
      <span><i class="legend-dot" style="background: var(--ok)"></i>Átlag: <strong class="mono">${fmtNum(avg, 2)} ${esc(unit)}</strong></span>
    </div>
  `;
}

/**
 * Responsive SVG Mileage Progression Chart (used on Eladási szervizlap).
 */
export function renderMileageChart(points = []) {
  if (!points || points.length < 2) return '';
  const minO = Math.min(...points.map((p) => p.odometer));
  const maxO = Math.max(...points.map((p) => p.odometer));
  const span = Math.max(100, maxO - minO);

  const w = 640;
  const h = 155;
  const padL = 62;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const pts = points.map((p, i) => {
    const x = padL + (plotW * i) / (points.length - 1);
    const y = padT + plotH - ((p.odometer - minO) / span) * plotH;
    return { ...p, x, y };
  });

  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  return `
    <div class="chart-box">
      <svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Kilométeróra futásteljesítmény görbe">
        <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="var(--border)" stroke-dasharray="3 3"/>
        <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="var(--border)"/>
        <text x="${padL - 8}" y="${padT + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10" font-family="var(--font-mono)">${maxO.toLocaleString('hu-HU')}</text>
        <text x="${padL - 8}" y="${padT + plotH + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10" font-family="var(--font-mono)">${minO.toLocaleString('hu-HU')}</text>
        <path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        ${pts.map((p) => `
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.4" fill="var(--surface)" stroke="var(--accent)" stroke-width="2">
            <title>${fmtDate(p.date)} – ${fmtKm(p.odometer)} (${esc(p.source)})</title>
          </circle>
        `).join('')}
        <text x="${pts[0].x}" y="${h - 7}" fill="var(--text-muted)" font-size="10">${fmtDate(pts[0].date)}</text>
        <text x="${pts[pts.length - 1].x}" y="${h - 7}" text-anchor="end" fill="var(--text-muted)" font-size="10">${fmtDate(pts[pts.length - 1].date)}</text>
      </svg>
    </div>
  `;
}
