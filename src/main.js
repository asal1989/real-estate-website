import './styles.css';

const app = document.querySelector('#app');
const state = {
  data: null,
  screen: 'building',
  floor: null,
  unit: null,
  view: '3d',
  fitout: 'open',
  atmosphere: 'day',
  labelsVisible: true,
  viewer: null,
  error: null,
  loading: true,
  imageScale: 1
};

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])
  );

const media = (value) => {
  if (!value) return null;
  try {
    const url = new URL(value, location.origin);
    return url.origin === location.origin || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
};

const area = (value) => (value == null ? '—' : `${Number(value).toLocaleString('en-IN')} sq ft`);

function viewAsset() {
  const { data, screen, floor, unit, view } = state;
  if (!data) return null;
  if (screen === 'building') {
    return data.project.building_model_url
      ? { type: '3d', url: media(data.project.building_model_url) }
      : {
          type: '3d',
          spec: {
            kind: 'building-stack',
            total_floors: 16,
            levels: data.floors.map((f) => ({ number: f.number, label: f.label }))
          }
        };
  }
  if (view === '2d') {
    return {
      type: '2d',
      url: media(screen === 'floor' ? floor?.plan_url : unit?.plan_url || floor?.plan_url)
    };
  }
  if (screen === 'floor') {
    return {
      type: '3d',
      url: media(floor?.model_url),
      spec: floor?.model_spec ? { ...floor.model_spec, fitout: state.fitout } : null
    };
  }
  return {
    type: '3d',
    url: media(unit?.model_url),
    spec: unit?.model_url ? null : { ...floor?.model_spec, fitout: state.fitout, selected_office: unit?.code }
  };
}

function render() {
  state.viewer?.destroy();
  state.viewer = null;

  if (state.loading) {
    app.innerHTML =
      '<div class="loading-screen"><div class="spinner"></div><p>Loading architectural 3D experience…</p></div>';
    return;
  }
  if (state.error) {
    app.innerHTML = `<main class="setup-screen"><div class="setup-card"><div class="brand-symbol">T</div><p class="eyebrow">Property explorer</p><h1>Project setup in progress</h1><p>${esc(state.error)}</p><p class="setup-detail">The viewer requires an approved project record, floor and unit data, and 3D or 2D assets. No property details will be invented.</p></div></main>`;
    return;
  }

  const { project, floors } = state.data;
  const screen = state.screen;
  const selected = state.unit;
  const asset = viewAsset();
  const displayedFloorCount = screen === 'building' ? asset?.spec?.total_floors || floors.length : floors.length;
  const floorCountLabel = screen === 'building' ? 'building floors' : 'floors available';
  const title =
    screen === 'building'
      ? project.name
      : screen === 'floor'
        ? state.floor.label
        : `${state.floor.label} · ${selected.code}`;
  const subtitle =
    screen === 'building'
      ? 'Select a highlighted floor directly on the 3D tower or from the floor index.'
      : screen === 'floor'
        ? 'Orbit the floorplate, switch fit-outs, or walk inside the full floor.'
        : 'Walk inside this office suite or review its architectural plan and terms.';

  const breadcrumb = `<button data-action="building">Building</button>${
    screen !== 'building'
      ? '<span>/</span><button data-action="floor">' + esc(state.floor.label) + '</button>'
      : ''
  }${screen === 'unit' ? '<span>/</span><strong>' + esc(selected.code) + '</strong>' : ''}`;

  const canWalk = (screen === 'floor' || screen === 'unit') && asset?.type === '3d' && asset?.spec?.kind === 'architectural-floor';

  app.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <a class="identity" href="/">
          <span class="identity-mark">${esc(project.name.charAt(0))}</span>
          <span>
            <strong>${esc(project.name)}</strong>
            <small>${esc(project.location || 'Architectural 3D Showcase')}</small>
          </span>
        </a>
        <nav aria-label="Main navigation">
          <button data-action="building" class="${screen === 'building' ? 'nav-active' : ''}">3D Building</button>
          <button data-action="floor" class="${screen === 'floor' ? 'nav-active' : ''}" ${!state.floor ? 'disabled' : ''}>Floor Explorer</button>
          <button data-action="unit" class="${screen === 'unit' ? 'nav-active' : ''}" ${!selected ? 'disabled' : ''}>Office Suite</button>
        </nav>
        <button class="top-cta" data-action="lead" data-kind="visit">Book Private Tour</button>
      </header>

      <div class="workspace">
        <aside class="rail">
          <div class="rail-title">
            <span class="eyebrow">SELECT LEVEL</span>
            <h2>Floors</h2>
          </div>
          <div class="floor-list">
            <button data-action="building" class="floor-button building-btn ${screen === 'building' ? 'active' : ''}">
              <span>Tower Overview</span>
              <small>16-storey massing</small>
            </button>
            ${floors
              .map(
                (f) =>
                  `<button data-floor="${esc(f.id)}" class="floor-button ${
                    state.floor?.id === f.id && screen !== 'building' ? 'active' : ''
                  }" aria-pressed="${state.floor?.id === f.id && screen !== 'building'}">
                    <span>${esc(f.label)}</span>
                    <small>${f.number}F · ${f.units.length} ${f.units.length === 1 ? 'office' : 'offices'}</small>
                  </button>`
              )
              .join('')}
          </div>
          <div class="rail-bottom">
            <span class="rail-dot"></span>
            <span>Real-time WebGL 3D</span>
          </div>
        </aside>

        <main class="main-area">
          <div class="page-intro">
            <div class="breadcrumbs">${breadcrumb}</div>
            <div class="headline">
              <div>
                <p class="eyebrow">${
                  screen === 'building'
                    ? 'ARCHITECTURAL MASSING'
                    : screen === 'floor'
                      ? 'INTERACTIVE FLOORPLATE'
                      : 'OFFICE SUITE'
                }</p>
                <h1>${esc(title)}</h1>
                <p>${esc(subtitle)}</p>
              </div>
              <div class="floor-counter">${displayedFloorCount}<span>${floorCountLabel}</span></div>
            </div>
          </div>

          <div class="viewer-frame">
            <div class="viewer-bar">
              <div class="viewer-bar-left">
                <div class="viewer-tab">${
                  screen === 'building'
                    ? '3D Tower & Plaza'
                    : screen === 'floor'
                      ? 'Full Floorplate'
                      : selected.code
                }</div>
                <div class="atmos-switch" role="group" aria-label="Lighting atmosphere">
                  <button data-atmos="day" class="${state.atmosphere === 'day' ? 'active' : ''}">Daylight</button>
                  <button data-atmos="golden" class="${state.atmosphere === 'golden' ? 'active' : ''}">Golden Hour</button>
                  <button data-atmos="evening" class="${state.atmosphere === 'evening' ? 'active' : ''}">Evening</button>
                </div>
              </div>
              <div class="view-toggle">
                <button data-view="3d" class="${state.view === '3d' ? 'active' : ''}" aria-pressed="${
                  state.view === '3d'
                }" ${
                  screen === 'building' ||
                  !(screen === 'floor'
                    ? state.floor.model_url || state.floor.model_spec
                    : state.unit.model_url || state.floor.model_spec)
                    ? 'disabled'
                    : ''
                }>3D View</button>
                <button data-view="2d" class="${state.view === '2d' ? 'active' : ''}" aria-pressed="${
                  state.view === '2d'
                }" ${screen === 'building' ? 'disabled' : ''}>2D Plan</button>
              </div>
            </div>

            ${
              asset?.type === '3d' && asset?.spec?.kind === 'architectural-floor'
                ? `<div class="fitout-toolbar">
                    <span>Interior Fit-out Concept</span>
                    <div class="fitout-switch" role="group" aria-label="Office fit-out option">
                      <button data-fitout="open" class="${state.fitout === 'open' ? 'active' : ''}" aria-pressed="${
                        state.fitout === 'open'
                      }">Open Plan</button>
                      <button data-fitout="cabins" class="${state.fitout === 'cabins' ? 'active' : ''}" aria-pressed="${
                        state.fitout === 'cabins'
                      }">Private Cabins</button>
                    </div>
                  </div>`
                : ''
            }

            <div class="viewer-body">
              ${
                asset?.url || asset?.spec
                  ? asset.type === '3d'
                    ? `<div id="three-stage" class="three-stage" role="img" aria-label="Interactive 3D property model"></div>
                       <div id="hover-pill" class="hover-pill" hidden></div>
                       ${
                         canWalk
                           ? `<div class="walk-top-actions">
                                <button class="walk-tour-btn" data-action="guided-tour" aria-pressed="false">Guided Tour</button>
                                <button class="walk-launch" data-action="walk" aria-pressed="false">Walk Inside</button>
                              </div>
                              <div class="walk-hud" hidden>
                                <svg id="walk-minimap" class="walk-minimap" viewBox="-50 -40 100 80" aria-label="Interactive floorplate minimap">
                                  <rect x="-48" y="-37" width="96" height="74" rx="2" class="mm-floor"/>
                                  <rect x="-10" y="-8" width="20" height="20" class="mm-core"/>
                                  <rect x="-34" y="-7.5" width="12" height="21" class="mm-core"/>
                                  <rect x="22" y="-7.5" width="12" height="21" class="mm-core"/>
                                  <rect x="-46" y="-8.5" width="10" height="17" class="mm-room mm-hit" data-waypoint="conference"/>
                                  <rect x="36" y="-8.5" width="10" height="17" class="mm-room mm-hit" data-waypoint="conference"/>
                                  <rect x="-21.5" y="-31.5" width="10" height="13" class="mm-room mm-hit" data-waypoint="pantry"/>
                                  <rect x="11.5" y="-31.5" width="10" height="13" class="mm-room mm-hit" data-waypoint="pantry"/>
                                  <rect x="-33" y="-31.5" width="10" height="13" class="mm-room mm-hit" data-waypoint="itroom"/>
                                  <rect x="23" y="-31.5" width="10" height="13" class="mm-room mm-hit" data-waypoint="itroom"/>
                                  <rect x="-9" y="-34" width="18" height="20" class="mm-room mm-hit" data-waypoint="toilets"/>
                                  <text x="0" y="-23" class="mm-label-sm">WC</text>
                                  <text x="-16.5" y="-24" class="mm-label-sm">PANTRY</text>
                                  <text x="16.5" y="-24" class="mm-label-sm">PANTRY</text>
                                  <text x="-28" y="-24" class="mm-label-sm">IT</text>
                                  <text x="28" y="-24" class="mm-label-sm">IT</text>
                                  <text x="-41" y="1" class="mm-label-sm">CONF</text>
                                  <text x="41" y="1" class="mm-label-sm">CONF</text>
                                  <text x="0" y="25" class="mm-label mm-hit" data-waypoint="lobby">LOBBY</text>
                                  <text x="-28" y="26" class="mm-label mm-hit" data-waypoint="workstations">OFFICE 1</text>
                                  <text x="28" y="26" class="mm-label mm-hit" data-waypoint="workstations">OFFICE 2</text>
                                  <g id="minimap-player" transform="translate(0, 26)">
                                    <polygon points="0,-5 3.5,3 0,1.5 -3.5,3" class="mm-arrow"/>
                                  </g>
                                </svg>
                                <div class="walk-waypoints">
                                  <button data-waypoint="lobby">Lobby</button>
                                  <button data-waypoint="entrance">Office Entrance</button>
                                  <button data-waypoint="reception">Reception</button>
                                  <button data-waypoint="conference">Conference Room</button>
                                  <button data-waypoint="workstations">Workstations</button>
                                  <button data-waypoint="pantry">Pantry</button>
                                  <button data-waypoint="itroom">IT / Server</button>
                                  <button data-waypoint="toilets">Restrooms</button>
                                  <button data-waypoint="window">Window View</button>
                                </div>
                                <span>Drag to look · W A S D to walk · Esc to exit</span>
                                <div class="walk-pad">
                                  <button data-walk-step="forward" aria-label="Walk forward">↑</button>
                                  <div>
                                    <button data-walk-turn="left" aria-label="Turn left">↶</button>
                                    <button data-walk-step="left" aria-label="Step left">←</button>
                                    <button data-walk-step="back" aria-label="Walk backward">↓</button>
                                    <button data-walk-step="right" aria-label="Step right">→</button>
                                    <button data-walk-turn="right" aria-label="Turn right">↷</button>
                                  </div>
                                </div>
                              </div>`
                           : ''
                       }
                       ${
                         asset.spec
                           ? `<div class="model-disclaimer">${
                               screen === 'building'
                                 ? 'Architectural massing preview · Click 2F / 3F / 4F to explore'
                                 : 'Drawing-derived 3D visualization · Illustrative fit-out'
                             }</div>`
                           : ''
                       }`
                    : `<div class="plan-image-wrap">
                        <div class="plan-map" style="width:${state.imageScale * 100}%">
                          <img src="${esc(asset.url)}" alt="${esc(title)} 2D plan" draggable="false">
                          ${
                            state.floor?.units
                              .map(
                                (u, i) =>
                                  `<button class="plan-hotspot ${state.unit?.id === u.id ? 'selected' : ''}" style="left:${
                                    i === 0 ? 32 : 55
                                  }%;top:35%" data-unit="${esc(u.id)}">${esc(u.code)}</button>`
                              )
                              .join('') || ''
                          }
                        </div>
                      </div>`
                  : `<div class="missing-asset">
                      <div class="asset-icon">▧</div>
                      <h3>${
                        screen === 'building'
                          ? 'Building model needed'
                          : state.view === '3d'
                            ? '3D model needed'
                            : '2D plan needed'
                      }</h3>
                      <p>${
                        screen === 'building'
                          ? 'Upload the approved building GLB model.'
                          : state.view === '3d'
                            ? 'Upload the approved GLB model for this view.'
                            : 'Upload the approved floor plan image for this view.'
                      }</p>
                    </div>`
              }
              <div id="viewer-error" class="viewer-error" hidden></div>
            </div>

            <div class="viewer-footer">
              <p>${
                screen === 'building'
                  ? 'Drag to orbit the tower, scroll to zoom, or click a floor badge to enter.'
                  : screen === 'floor'
                    ? 'Click Walk Inside to explore at eye level, or select an office below.'
                    : state.view === '2d'
                      ? 'Use the controls to zoom into the architectural plan.'
                      : 'Drag to rotate, scroll to zoom, or click Walk Inside.'
              }</p>
              <div class="viewer-controls">
                ${canWalk ? `<button data-action="toggle-labels" aria-pressed="${state.labelsVisible}" title="Toggle 3D room labels">Labels</button>` : ''}
                ${asset?.type === '3d' ? '<button data-action="auto-rotate" aria-pressed="false" title="Toggle auto-orbit">Auto-Orbit</button>' : ''}
                <button data-action="zoom-out" aria-label="Zoom out">−</button>
                <button data-action="reset-view" aria-label="Reset camera">Reset</button>
                <button data-action="zoom-in" aria-label="Zoom in">+</button>
                <button data-action="fullscreen" aria-label="Toggle fullscreen" title="Fullscreen">⛶</button>
              </div>
            </div>
          </div>

          ${
            screen === 'floor'
              ? `<section class="unit-strip">
                  <div class="strip-heading">
                    <h2>Suites on ${esc(state.floor.label)}</h2>
                    <span>${state.floor.units.length} offices</span>
                  </div>
                  <div class="unit-grid">
                    ${
                      state.floor.units
                        .map(
                          (u) =>
                            `<button data-unit="${esc(u.id)}" class="unit-card">
                              <span class="unit-code">${esc(u.code)}</span>
                              <span class="unit-config">${esc(u.configuration)}</span>
                              <span class="unit-area">${
                                u.carpet_area_sqft ? area(u.carpet_area_sqft) : 'Area to be confirmed'
                              }</span>
                              <span class="status ${esc(u.status)}">${esc(u.status)}</span>
                            </button>`
                        )
                        .join('') || '<p class="no-units">No approved office schedule has been added for this floor.</p>'
                    }
                  </div>
                </section>`
              : ''
          }
        </main>

        <aside class="detail-panel">
          ${
            screen === 'unit'
              ? unitDetails(selected)
              : screen === 'floor'
                ? floorDetails(state.floor)
                : buildingDetails(project, floors)
          }
        </aside>
      </div>

      <footer class="footer">
        <span>${esc(project.name)}${project.rera_number ? ' · RERA ' + esc(project.rera_number) : ''}</span>
        <span>Property information is subject to confirmation by the sales team.</span>
      </footer>
    </div>
    <dialog id="lead-dialog" class="lead-dialog">
      <form method="dialog"><button class="dialog-close" aria-label="Close">×</button></form>
      <div id="lead-content"></div>
    </dialog>`;

  bind();
  if ((asset?.url || asset?.spec) && asset.type === '3d') mountViewer(asset);
}

function buildingDetails(project, floors) {
  return `
    <div class="panel-label">PROJECT OVERVIEW</div>
    <h2>${esc(project.name)}</h2>
    <p class="panel-location">${esc(project.location || 'Commercial Office Tower')}</p>
    <div class="panel-divider"></div>
    <p class="panel-copy">${esc(project.description || 'Select a floor to explore its office layout and walk inside.')}</p>
    <div class="fact-row"><span>Interactive floors</span><strong>${floors.length} levels</strong></div>
    <div class="fact-row"><span>Offices marked</span><strong>${floors.reduce((n, f) => n + f.units.length, 0)} suites</strong></div>
    <div class="fact-row"><span>3D Walkthrough</span><strong>Available on all floors</strong></div>
    <button class="primary-button" data-action="lead" data-kind="visit">Book a Private Tour</button>
    <p class="panel-small">Architectural drawings are advance copies. Commercial terms require confirmation.</p>`;
}

function floorDetails(floor) {
  return `
    <div class="panel-label">SELECTED FLOOR</div>
    <h2>${esc(floor.label)}</h2>
    <p class="panel-location">Explore the full floorplate or choose a suite.</p>
    <div class="panel-divider"></div>
    <div class="fact-row"><span>Offices marked</span><strong>${floor.units.length} suites</strong></div>
    <div class="fact-row"><span>Availability</span><strong>To be confirmed</strong></div>
    <div class="fact-row"><span>Plan source</span><strong>Architectural drawing</strong></div>
    <button class="primary-button" data-action="walk-if-ready">Walk Inside ${esc(floor.label)}</button>
    <button class="secondary-button" data-action="lead" data-kind="visit">Book a Site Visit</button>`;
}

function unitDetails(unit) {
  return `
    <div class="panel-label">SELECTED SUITE</div>
    <h2>${esc(unit.code)}</h2>
    <span class="status ${esc(unit.status)}">${esc(unit.status)}</span>
    <p class="panel-copy">${esc(unit.description || unit.configuration)}</p>
    <div class="panel-divider"></div>
    <div class="fact-row"><span>Use</span><strong>${esc(unit.configuration)}</strong></div>
    <div class="fact-row"><span>Carpet area</span><strong>${area(unit.carpet_area_sqft)}</strong></div>
    <div class="fact-row"><span>Built-up area</span><strong>${area(unit.built_up_area_sqft)}</strong></div>
    <div class="fact-row"><span>Facing</span><strong>${esc(unit.facing || '—')}</strong></div>
    ${unit.price_display ? `<div class="price-box"><span>Indicative price</span><strong>${esc(unit.price_display)}</strong></div>` : ''}
    ${unit.offer_text ? `<div class="offer-box"><span>SALES OFFER</span><p>${esc(unit.offer_text)}</p></div>` : ''}
    <div class="panel-actions">
      <button class="primary-button" data-action="lead" data-kind="offer">Request Sales Offer</button>
      <button class="secondary-button" data-action="lead" data-kind="enquiry">Enquire About Suite</button>
      ${media(unit.tour_url) ? `<button class="secondary-button" data-action="tour">Virtual Tour</button>` : ''}
    </div>
    <p class="panel-small">Area, price and availability are awaiting the project sales schedule.</p>`;
}

function bind() {
  app.querySelectorAll('[data-floor]').forEach((button) =>
    button.addEventListener('click', () => selectFloor(button.dataset.floor))
  );
  app.querySelectorAll('[data-unit]').forEach((button) =>
    button.addEventListener('click', () => selectUnit(button.dataset.unit))
  );
  app.querySelectorAll('[data-view]').forEach((button) =>
    button.addEventListener('click', () => {
      state.view = button.dataset.view;
      render();
    })
  );
  app.querySelectorAll('[data-fitout]').forEach((button) =>
    button.addEventListener('click', () => {
      state.fitout = button.dataset.fitout;
      render();
    })
  );
  app.querySelectorAll('[data-atmos]').forEach((button) =>
    button.addEventListener('click', () => {
      state.atmosphere = button.dataset.atmos;
      app.querySelectorAll('[data-atmos]').forEach((b) =>
        b.classList.toggle('active', b.dataset.atmos === state.atmosphere)
      );
      state.viewer?.setAtmosphere(state.atmosphere);
    })
  );
  app.querySelectorAll('[data-waypoint]').forEach((button) =>
    button.addEventListener('click', () => {
      state.viewer?.stopGuidedTour();
      state.viewer?.flyToWaypoint(button.dataset.waypoint);
    })
  );
  app.querySelectorAll('[data-action]').forEach((button) =>
    button.addEventListener('click', () => action(button.dataset.action, button.dataset.kind))
  );
  app.querySelectorAll('[data-walk-step]').forEach((button) => {
    let timer;
    const stop = () => {
      clearInterval(timer);
      timer = null;
    };
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      state.viewer?.walkStep(button.dataset.walkStep);
      timer = setInterval(() => state.viewer?.walkStep(button.dataset.walkStep, 0.85), 110);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, stop);
    button.addEventListener('click', (event) => {
      if (event.detail === 0) state.viewer?.walkStep(button.dataset.walkStep);
    });
  });
  app.querySelectorAll('[data-walk-turn]').forEach((button) =>
    button.addEventListener('click', () => state.viewer?.walkTurn(button.dataset.walkTurn))
  );
}

function syncWalkUI(walking) {
  const button = app.querySelector('.walk-launch');
  const hud = app.querySelector('.walk-hud');
  if (button) {
    button.textContent = walking ? 'Exit Walkthrough' : 'Walk Inside';
    button.setAttribute('aria-pressed', String(walking));
  }
  if (hud) hud.hidden = !walking;
  const help = app.querySelector('.viewer-footer p');
  if (help && (state.screen === 'unit' || state.screen === 'floor')) {
    help.textContent = walking
      ? 'Use W A S D or the arrows to walk. Drag the scene to look around, or pick a waypoint.'
      : 'Click Walk Inside to explore at eye level, or drag to orbit.';
  }
}

function selectFloor(id) {
  const floor = state.data.floors.find((f) => f.id === id);
  if (!floor) return;
  state.floor = floor;
  state.unit = null;
  state.screen = 'floor';
  state.view = floor.model_url || floor.model_spec ? '3d' : '2d';
  render();
}

function selectUnit(id) {
  const unit = state.floor?.units.find((u) => u.id === id);
  if (!unit) return;
  state.unit = unit;
  state.screen = 'unit';
  state.view = unit.model_url || state.floor.model_spec ? '3d' : '2d';
  render();
}

function zoomView(direction) {
  if (state.viewer) {
    if (direction === 0) state.viewer.reset();
    else state.viewer.zoom(direction);
    return;
  }
  state.imageScale = direction === 0 ? 1 : Math.max(1, Math.min(3, state.imageScale + (direction > 0 ? 0.25 : -0.25)));
  const map = document.querySelector('.plan-map');
  if (map) map.style.width = `${state.imageScale * 100}%`;
}

function action(name, kind) {
  if (name === 'building') {
    state.screen = 'building';
    state.view = '3d';
    render();
  }
  if (name === 'floor' && state.floor) {
    state.screen = 'floor';
    state.unit = null;
    state.view = state.floor.model_url || state.floor.model_spec ? '3d' : '2d';
    render();
  }
  if (name === 'unit' && state.unit) {
    state.screen = 'unit';
    render();
  }
  if (name === 'zoom-in') zoomView(1);
  if (name === 'zoom-out') zoomView(-1);
  if (name === 'reset-view') zoomView(0);
  if ((name === 'walk' || name === 'walk-if-ready') && state.viewer) {
    state.viewer.setWalkMode(!state.viewer.walkMode);
  }
  if (name === 'guided-tour' && state.viewer) {
    if (state.viewer.tourTimer) state.viewer.stopGuidedTour();
    else state.viewer.startGuidedTour();
  }
  if (name === 'auto-rotate' && state.viewer) {
    const next = !state.viewer.controls.autoRotate;
    state.viewer.setAutoRotate(next);
    const btn = app.querySelector('[data-action="auto-rotate"]');
    if (btn) btn.setAttribute('aria-pressed', String(next));
  }
  if (name === 'toggle-labels' && state.viewer) {
    state.labelsVisible = !state.labelsVisible;
    state.viewer.setLabelsVisible(state.labelsVisible);
    const btn = app.querySelector('[data-action="toggle-labels"]');
    if (btn) btn.setAttribute('aria-pressed', String(state.labelsVisible));
  }
  if (name === 'fullscreen') {
    const frame = document.querySelector('.viewer-frame');
    if (document.fullscreenElement) document.exitFullscreen();
    else frame?.requestFullscreen?.();
  }
  if (name === 'lead') openLead(kind);
  if (name === 'tour' && media(state.unit?.tour_url)) {
    window.open(media(state.unit.tour_url), '_blank', 'noopener,noreferrer');
  }
}

async function mountViewer(asset) {
  const stage = document.querySelector('#three-stage');
  if (!stage) return;
  const { PropertyViewer } = await import('./viewer.js');
  if (!stage.isConnected) return;

  const hoverPill = document.querySelector('#hover-pill');
  const viewer = new PropertyViewer(
    stage,
    (kind, id) => {
      if (kind === 'floor') {
        const floor = state.data.floors.find((f) => f.id === id || String(f.number) === id);
        if (floor) selectFloor(floor.id);
      }
      if (kind === 'unit') {
        const unit = state.floor?.units.find((u) => u.id === id || u.code === id);
        if (unit) selectUnit(unit.id);
      }
    },
    {
      onHoverFloor: (floorNum) => {
        if (!hoverPill) return;
        if (!floorNum) {
          hoverPill.hidden = true;
          return;
        }
        const floor = state.data.floors.find((f) => String(f.number) === floorNum);
        if (floor) {
          hoverPill.textContent = `Click to explore ${floor.label} (${floor.units.length} offices)`;
          hoverPill.hidden = false;
        }
      }
    }
  );

  state.viewer = viewer;
  viewer.setAtmosphere(state.atmosphere);
  viewer.setLabelsVisible(state.labelsVisible);
  viewer.onWalkChange = syncWalkUI;
  viewer.onWalkPosition = ({ x, z, yaw }) => {
    const player = document.querySelector('#minimap-player');
    if (player) {
      const deg = (-yaw * 180) / Math.PI;
      player.setAttribute('transform', `translate(${x.toFixed(2)}, ${z.toFixed(2)}) rotate(${deg.toFixed(1)})`);
    }
  };
  viewer.onTourChange = (activeKey) => {
    const tourBtn = app.querySelector('.walk-tour-btn');
    if (tourBtn) {
      tourBtn.setAttribute('aria-pressed', String(Boolean(activeKey)));
      tourBtn.textContent = activeKey ? 'Stop Tour' : 'Guided Tour';
    }
    app.querySelectorAll('[data-waypoint]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.waypoint === activeKey);
    });
  };
  try {
    if (asset.spec) await viewer.loadSpec(asset.spec);
    else await viewer.load(asset.url);
  } catch {
    const error = document.querySelector('#viewer-error');
    if (error && state.viewer === viewer) {
      error.hidden = false;
      error.textContent = 'The 3D model could not be loaded. Please check the asset URL and file format.';
    }
  }
}

function openLead(kind) {
  const dialog = document.querySelector('#lead-dialog');
  const office = state.unit ? state.unit.code : state.floor?.label || state.data.project.name;
  document.querySelector('#lead-content').innerHTML = `
    <p class="eyebrow">${kind === 'offer' ? 'SALES OFFER' : kind === 'visit' ? 'SITE VISIT' : 'ENQUIRY'}</p>
    <h2>${kind === 'offer' ? 'Request an offer' : kind === 'visit' ? 'Book a private tour' : 'Ask about this office'}</h2>
    <p class="form-context">Interest: ${esc(office)}</p>
    <form id="lead-form">
      <div class="form-grid">
        <label>Full name<input name="name" required minlength="2" maxlength="120" autocomplete="name"></label>
        <label>Phone<input name="phone" required pattern="[+0-9() .-]{8,20}" autocomplete="tel"></label>
        <label>Email <span>optional</span><input name="email" type="email" autocomplete="email"></label>
        <label>Preferred date <span>optional</span><input name="preferredDate" type="date"></label>
      </div>
      <label>Message <span>optional</span><textarea name="message" maxlength="2000" rows="3"></textarea></label>
      <label class="consent"><input name="consent" type="checkbox" required><span>I agree to be contacted about this property.</span></label>
      <input name="website" class="honeypot" tabindex="-1" autocomplete="off" aria-hidden="true">
      <button class="primary-button" type="submit">Send request</button>
      <p id="lead-result" role="status"></p>
    </form>`;
  dialog.showModal();
  document.querySelector('#lead-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const fd = new FormData(form);
    const submit = form.querySelector('button[type=submit]');
    const result = form.querySelector('#lead-result');
    submit.disabled = true;
    result.textContent = 'Sending…';
    const payload = {
      projectId: state.data.project.id,
      unitId: state.unit?.id || null,
      kind,
      name: fd.get('name'),
      phone: fd.get('phone'),
      email: fd.get('email') || '',
      preferredDate: fd.get('preferredDate') || null,
      message: fd.get('message') || '',
      consent: fd.get('consent') === 'on',
      website: fd.get('website') || ''
    };
    try {
      const response = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Unable to send request.');
      result.textContent = 'Your request was received. The sales team can follow up using the details provided.';
      form.reset();
    } catch (error) {
      result.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });
}

async function init() {
  try {
    const response = await fetch('/api/project');
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Project unavailable.');
    state.data = body;
    document.title = `${body.project.name} · 3D Architectural Explorer`;
    if (body.floors.length) {
      state.floor = body.floors[0];
    }
    state.screen = 'building';
    state.view = '3d';
  } catch (error) {
    state.error = error.message;
  } finally {
    state.loading = false;
    render();
  }
}
init();
