const DATA_URL = "data/companies.json";

const state = {
  companies: [],
  filteredCompanies: [],
  currentRoot: null,
  selectedCompanyId: null,
  picks: new Set(),
  viewMode: "radial",
  studyPage: 1,
  radialScale: 1,
  sortKey: "name",
  sortDirection: "asc",
  filters: {
    search: "",
    country: "",
    businessType: "",
    subType: "",
    tag: ""
  }
};

const palette = ["#5ca8ff", "#67d38a", "#a06bff", "#ffb257", "#ff6b8a", "#55d3c1", "#ff78d9", "#7aa0ff", "#98a8bf"];
const colors = new Map();
const color = name => colors.get(name) || "#64748b";
const searchIndex = new Map();
const compareRows = new WeakMap();
let lastReview = null;
const studyIndex = new Map();
const studyPageSize = 12;
const sources = new Map([
  ["engineering", "engineering_blog_url"], ["ai", "ai_blog_url"], ["careers", "careers_url"]
]);
const columns = [
  ["name", "Company"], ["business_type", "Business Type"], ["sub_type", "Sub-type"],
  ["country", "Country"], ["hq_city", "HQ"], ["founded_year", "Founded"],
  ["employee_count_bucket", "Employees"], ["actions", "Links"]
];

const elements = {
  visualizationHost: document.getElementById("visualization"),
  breadcrumb: document.getElementById("breadcrumb"),
  detailsPanel: document.getElementById("details-panel"),
  inspectSelection: document.getElementById("inspect-selection"),
  activeSummary: document.getElementById("active-summary"),
  activeFilters: document.getElementById("active-filters"),
  quickSearch: document.getElementById("quick-search"),
  picks: document.getElementById("picks"),
  pickedNames: document.getElementById("picked-names"),
  picksOnly: document.getElementById("picks-only"),
  compareTools: document.getElementById("compare-tools"),
  sort: document.getElementById("compare-sort"),
  direction: document.getElementById("compare-direction"),
  exportCsv: document.getElementById("compare-export"),
  studyTools: document.getElementById("study-tools"),
  source: document.getElementById("study-source"),
  unread: document.getElementById("study-unread"),
  resume: document.getElementById("study-resume"),
  undo: document.getElementById("study-undo"),
  export: document.getElementById("study-export"),
  importChecks: document.getElementById("study-import"),
  studyFile: document.getElementById("study-file"),
  notice: document.getElementById("study-notice"),
  progress: document.getElementById("study-progress"),
  studySummary: document.getElementById("study-summary"),
  storage: document.getElementById("study-storage"),
  chartStatus: document.getElementById("chart-status"),
  visibleCount: document.getElementById("visible-count"),
  legend: document.getElementById("legend"),
  categoryGrid: document.getElementById("category-grid"),
  relatedCompanies: document.getElementById("related-companies"),
  resultCount: document.getElementById("result-count"),
  modeIndicator: document.getElementById("mode-indicator"),
  modeLabel: document.getElementById("mode-label"),
  vizHeading: document.getElementById("viz-heading"),
  vizSubtitle: document.getElementById("viz-subtitle"),
  vizHelper: document.getElementById("viz-helper"),
  statCompanies: document.getElementById("stat-companies"),
  statBusinessTypes: document.getElementById("stat-business-types"),
  statCountries: document.getElementById("stat-countries"),
  clearSelection: document.getElementById("clear-selection"),
  workspaceGrid: document.getElementById("workspace-grid"),
  filtersRail: document.getElementById("filters-rail"),
  filtersBody: document.getElementById("filters-body"),
  toggleFilters: document.getElementById("toggle-filters"),
  fitView: document.getElementById("fit-view"),
  zoomIn: document.getElementById("zoom-in"),
  zoomOut: document.getElementById("zoom-out")
};

const inputs = {
  search: document.getElementById("search-input"),
  country: document.getElementById("country-select"),
  businessType: document.getElementById("business-type-select"),
  subType: document.getElementById("sub-type-select"),
  tag: document.getElementById("tag-select")
};

const viewButtons = [...document.querySelectorAll("[data-view-mode]")];
const tooltip = document.createElement("div");
tooltip.className = "tooltip hidden";
document.body.appendChild(tooltip);

let resizeTimer = null;
let radialScene = null;
let filtersCollapsed = false;
let loadingCharts = false;
let searchFrame = null;

document.getElementById("reset-filters").addEventListener("click", () => resetFilters());
elements.picksOnly.onchange = () => applyFilters();
document.getElementById("clear-picks").onclick = () => {
  state.picks.clear();
  elements.picksOnly.checked = false;
  syncPicks();
  applyFilters();
  elements.quickSearch.focus();
};
document.getElementById("study-picks").onclick = () => {
  state.viewMode = "study";
  elements.source.value = "all";
  updateViewModeUI();
  resetFilters(true);
  elements.source.focus();
};
document.getElementById("compare-picks").onclick = () => {
  state.viewMode = "compare";
  updateViewModeUI();
  resetFilters(true);
  elements.visualizationHost.querySelector("tbody tr")?.focus();
};
for (const [key, label] of columns) {
  if (key !== "actions") elements.sort.add(new Option(label, key));
}
elements.sort.onchange = () => toggleSort(elements.sort.value);
elements.direction.onclick = () => toggleSort(state.sortKey);
elements.exportCsv.onclick = exportComparison;
elements.source.addEventListener("change", () => renderStudy());
elements.unread.addEventListener("change", () => renderStudy());
elements.importChecks.onclick = () => elements.studyFile.click();
elements.studyFile.onchange = importStudy;
elements.undo.onclick = () => {
  if (!lastReview) return;
  const { urls, checked, imported } = lastReview;
  const restored = new Set(saveReviews(urls, !checked));
  elements.notice.textContent = imported ? `Import undone. Restored ${restored.size} checks.` : "";
  lastReview = null;
  elements.undo.hidden = true;
  const index = studyItems().filter(showStudyItem).findIndex(entry => restored.has(entry.url));
  renderStudy(index < 0 ? state.studyPage : 1 + Math.floor(index / studyPageSize));
  const checks = elements.visualizationHost.querySelectorAll(".study-links input");
  (checks[index % studyPageSize] || elements.unread).focus();
};
const { reviewed, loadReviews, saveReviews } = createReviewStore(elements.storage, refreshReviews);
elements.resume.addEventListener("click", () => {
  const index = studyItems().filter(showStudyItem).findIndex(item => !reviewed.has(item.url));
  if (index < 0) return;
  renderStudy(1 + Math.floor(index / studyPageSize));
  const links = elements.visualizationHost.querySelectorAll(".study-link");
  links[index % studyPageSize].focus();
});
// Resolve the live view when the link is used, rather than rebuilding cached rows.
function prepareProfile(event) {
  const link = event.target.closest('a[href^="companies/"]:not([href$="index.html"])');
  if (!link || !state.companies.length) return;
  const params = new URLSearchParams(location.search);
  const context = new URLSearchParams();
  for (const key of [...Object.keys(state.filters), "company", "view", "picks", "only",
    "source", "unread", "page", "sort", "order"]) {
    if (params.has(key)) context.set(key, params.get(key));
  }
  context.set("return", link.id || (link.closest("#details-panel") ? "details-heading" : "viz-heading"));
  link.setAttribute("href", `${link.getAttribute("href").split("#")[0]}#${context}`);
}
for (const event of ["click", "auxclick", "contextmenu"]) {
  document.addEventListener(event, prepareProfile, true);
}
elements.export.addEventListener("click", exportStudy);
elements.clearSelection.addEventListener("click", clearSelection);
elements.toggleFilters.addEventListener("click", toggleFiltersRail);
document.getElementById("find-company").addEventListener("click", () => {
  if (filtersCollapsed) toggleFiltersRail();
  inputs.search.focus({ preventScroll: true });
  inputs.search.scrollIntoView({ block: "center" });
});
elements.fitView.addEventListener("click", () => {
  state.radialScale = 1;
  renderVisualization(state.currentRoot);
});
elements.zoomIn.addEventListener("click", () => {
  if (state.viewMode !== "radial") return;
  state.radialScale = Math.min(1.45, state.radialScale + 0.12);
  renderVisualization(state.currentRoot);
});
elements.zoomOut.addEventListener("click", () => {
  if (state.viewMode !== "radial") return;
  state.radialScale = Math.max(0.78, state.radialScale - 0.12);
  renderVisualization(state.currentRoot);
});

for (const input of [inputs.search, elements.quickSearch]) {
  input.addEventListener("input", () => {
    state.filters.search = input.value;
    cancelAnimationFrame(searchFrame);
    searchFrame = requestAnimationFrame(() => applyFilters(1, true));
  });
}

["country", "businessType", "subType", "tag"].forEach((key) => {
  inputs[key].addEventListener("change", (event) => {
    state.filters[key] = event.target.value.trim();
    applyFilters();
  });
});

viewButtons.forEach((button) => {
  button.addEventListener("click", () => {
    state.viewMode = button.dataset.viewMode;
    updateViewModeUI();
    syncUrl();
    renderVisualization(state.currentRoot);
  });
});

window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  if (isChart() && state.companies.length) {
    resizeTimer = window.setTimeout(() => renderVisualization(state.currentRoot), 140);
  }
});

async function init() {
  const response = await fetch(DATA_URL);
  if (!response.ok) throw new Error(`Company data: ${response.status}`);
  const companies = await response.json();
  state.companies = companies;
  uniqueSorted(companies.map(company => company.business_type)).forEach((name, index) => {
    colors.set(name, palette[index % palette.length]);
  });
  for (const company of companies) {
    searchIndex.set(company.id, [company.name, company.business_type, ...company.sub_type,
      ...company.tags, company.description_short, company.country, company.hq_city, company.ceo]
      .join(" ").toLowerCase());
  }
  populateFilters(companies);
  const sectors = document.createElement("div");
  sectors.className = "sector-key";
  sectors.setAttribute("role", "group");
  sectors.setAttribute("aria-label", "Filter by industry. Numbers show directory totals.");
  for (const [name, color] of colors) {
    const sector = document.createElement("button");
    sector.type = "button";
    sector.style.setProperty("--sector", color);
    sector.dataset.sector = name;
    const total = document.createElement("span");
    total.textContent = companies.filter(company => company.business_type === name).length;
    sector.append(name, total);
    sector.onclick = () => {
      state.filters.businessType = state.filters.businessType === name ? "" : name;
      applyFilters();
    };
    sectors.append(sector);
  }
  document.querySelector(".hero-card--dashboard").after(sectors);
  updateHeroStats(companies);
  const params = new URLSearchParams(location.search);
  const known = new Set(companies.map(company => company.id));
  for (const id of (params.get("picks") || "").split(",")) {
    if (known.has(id)) state.picks.add(id);
  }
  elements.picksOnly.checked = state.picks.size > 0 && params.get("only") === "1";
  syncPicks();
  for (const [key, input] of Object.entries(inputs)) {
    const value = params.get(key);
    if (value && (key === "search" || Array.from(input.options).some(option => option.value === value))) {
      state.filters[key] = value;
    }
  }
  const view = params.get("view");
  indexStudyLinks(companies);
  if (studyIndex.has(params.get("source"))) elements.source.value = params.get("source");
  elements.unread.checked = params.get("unread") === "1";
  loadReviews();
  if (viewButtons.some(button => button.dataset.viewMode === view)) state.viewMode = view;
  else if (window.matchMedia("(max-width: 760px)").matches) state.viewMode = "compare";
  if (columns.some(([key]) => key !== "actions" && key === params.get("sort"))) {
    state.sortKey = params.get("sort");
    state.sortDirection = params.get("order") === "desc" ? "desc" : "asc";
  }
  state.selectedCompanyId = params.get("company");
  updateViewModeUI();
  applyFilters(Math.max(1, parseInt(params.get("page"), 10) || 1));
  const destination = location.hash.slice(1);
  if (/^profile-(study|compare)-/.test(destination)) {
    const target = document.getElementById(destination) ||
      elements.visualizationHost.querySelector(".study-links h3 a") || elements.vizHeading;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center" });
    history.replaceState(history.state, "", location.pathname + location.search);
  }
}

function syncUrl() {
  if (!state.companies.length) return;
  const url = new URL(location.href);
  const values = { ...state.filters, company: state.selectedCompanyId, view: state.viewMode,
    picks: [...state.picks].join(","), only: elements.picksOnly.checked ? "1" : "",
    source: state.viewMode === "study" ? elements.source.value : "",
    unread: state.viewMode === "study" && elements.unread.checked ? "1" : "",
    page: state.viewMode === "study" && state.studyPage > 1 ? String(state.studyPage) : "",
    sort: state.viewMode === "compare" ? state.sortKey : "",
    order: state.viewMode === "compare" ? state.sortDirection : "" };
  for (const [key, value] of Object.entries(values)) {
    if (value?.trim()) url.searchParams.set(key, value.trim());
    else url.searchParams.delete(key);
  }
  if (url.href !== location.href) history.replaceState(history.state, "", url);
}

function resetFilters(onlyPicks = false) {
  state.filters = { search: "", country: "", businessType: "", subType: "", tag: "" };
  elements.picksOnly.checked = onlyPicks;
  elements.unread.checked = false;
  state.radialScale = 1;
  syncInputs();
  applyFilters();
}

function syncPicks() {
  const count = state.picks.size;
  elements.picks.hidden = !count;
  document.getElementById("pick-count").textContent = `${count} ${count === 1 ? "company" : "companies"} picked`;
  document.querySelectorAll(".pick-company").forEach(syncPickButton);
  const names = elements.pickedNames;
  names.replaceChildren();
  for (const company of state.companies) {
    if (!state.picks.has(company.id)) continue;
    const remove = createElement("button", { className: "filter-chip", text: `${company.name} ×` });
    remove.type = "button";
    remove.setAttribute("aria-label", `Remove ${company.name} from picks`);
    remove.onclick = () => {
      const index = Array.from(names.children).indexOf(remove);
      togglePick(company);
      (names.children[index] || names.lastElementChild || elements.quickSearch).focus();
    };
    names.append(remove);
  }
}

function togglePick(company) {
  if (!state.picks.delete(company.id)) state.picks.add(company.id);
  syncPicks();
  if (elements.picksOnly.checked) {
    if (!state.picks.size) elements.picksOnly.checked = false;
    applyFilters(state.studyPage);
  } else syncUrl();
}

function syncPickButton(button) {
  const picked = state.picks.has(button.dataset.id);
  if (button.getAttribute("aria-pressed") === String(picked)) return;
  button.setAttribute("aria-pressed", String(picked));
  button.textContent = picked ? "✓ Picked" : "+ Pick";
}

function pickButton(company) {
  const button = createElement("button", { className: "pick-company" });
  button.type = "button";
  button.dataset.id = company.id;
  button.setAttribute("aria-label", `Pick ${company.name}`);
  syncPickButton(button);
  button.onclick = event => {
    event.stopPropagation();
    const focused = document.activeElement === button;
    togglePick(company);
    if (!button.isConnected) (state.picks.size ? elements.picksOnly : elements.quickSearch).focus();
    else if (focused && document.activeElement !== button) button.focus({ preventScroll: true });
  };
  return button;
}

function clearSelection() {
  state.selectedCompanyId = null;
  renderDetails();
  renderRelatedCompanies();
  if (state.viewMode === "compare") {
    updateCompareSelectionState();
    updateBreadcrumb();
  } else renderVisualization(state.currentRoot);
}

function toggleFiltersRail() {
  filtersCollapsed = !filtersCollapsed;
  elements.workspaceGrid.classList.toggle("workspace-grid--filters-collapsed", filtersCollapsed);
  elements.filtersRail.classList.toggle("filters-rail--collapsed", filtersCollapsed);
  elements.filtersBody.hidden = filtersCollapsed;
  elements.toggleFilters.setAttribute("aria-expanded", String(!filtersCollapsed));
  elements.toggleFilters.setAttribute("aria-label", filtersCollapsed ? "Expand filters rail" : "Collapse filters rail");
  elements.toggleFilters.textContent = filtersCollapsed ? "⟩" : "⟨";
}

function syncInputs() {
  document.querySelectorAll("[data-sector]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.sector === state.filters.businessType));
  });
  elements.quickSearch.value = state.filters.search;
  inputs.search.value = state.filters.search;
  inputs.country.value = state.filters.country;
  inputs.businessType.value = state.filters.businessType;
  inputs.subType.value = state.filters.subType;
  inputs.tag.value = state.filters.tag;
}

function populateFilters(companies) {
  fillSelect(inputs.country, uniqueSorted(companies.map((company) => company.country)), "All countries");
  fillSelect(inputs.businessType, uniqueSorted(companies.map((company) => company.business_type)), "All business types");
  fillSelect(inputs.subType, uniqueSorted(companies.flatMap((company) => company.sub_type)), "All sub-types");
  fillSelect(inputs.tag, uniqueSorted(companies.flatMap((company) => company.tags)), "All field tags");
}

function fillSelect(select, values, label) {
  select.innerHTML = "";
  const defaultOption = document.createElement("option");
  defaultOption.value = "";
  defaultOption.textContent = label;
  select.appendChild(defaultOption);
  values.forEach((value) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    select.appendChild(option);
  });
}

function uniqueSorted(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function applyFilters(studyPage = 1, searchOnly = false) {
  if (!state.companies.length) return;
  cancelAnimationFrame(searchFrame);
  const { search, country, businessType, subType, tag } = state.filters;
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);

  const matches = state.companies.filter((company) => {
    return (
      (!elements.picksOnly.checked || state.picks.has(company.id)) &&
      words.every(word => searchIndex.get(company.id).includes(word)) &&
      (!country || company.country === country) &&
      (!businessType || company.business_type === businessType) &&
      (!subType || company.sub_type.includes(subType)) &&
      (!tag || company.tags.includes(tag))
    );
  });

  const changed = matches.length !== state.filteredCompanies.length ||
    matches.some((company, index) => company !== state.filteredCompanies[index]);
  syncInputs();
  renderActiveFilterChips();
  if (searchOnly && !changed && studyPage === state.studyPage) {
    syncUrl();
    return;
  }
  state.studyPage = studyPage;
  state.filteredCompanies = matches;
  if (state.selectedCompanyId !== null && !state.filteredCompanies.some((company) => company.id === state.selectedCompanyId)) {
    state.selectedCompanyId = null;
  }

  if (changed) state.currentRoot = null;
  renderSummary();
  renderLegend();
  renderVisualization(state.currentRoot);
  renderDetails();
  renderRelatedCompanies();
  renderCategoryGrid();
}

function buildHierarchy(companies) {
  const root = { name: "All companies", children: [] };
  const businessTypeMap = new Map();

  companies.forEach((company) => {
    if (!businessTypeMap.has(company.business_type)) {
      const node = { name: company.business_type, children: [] };
      businessTypeMap.set(company.business_type, node);
      root.children.push(node);
    }
    const businessNode = businessTypeMap.get(company.business_type);
    const subTypeValue = company.sub_type[0] ?? "Other";
    let subTypeNode = businessNode.children.find((child) => child.name === subTypeValue);
    if (!subTypeNode) {
      subTypeNode = { name: subTypeValue, children: [] };
      businessNode.children.push(subTypeNode);
    }
    subTypeNode.children.push({ name: company.name, value: 1, companyId: company.id, company });
  });

  return d3.hierarchy(root).sum((node) => node.value || 0).sort((a, b) => b.value - a.value);
}

function renderSummary() {
  const count = state.filteredCompanies.length;
  elements.resultCount.textContent = String(count);
  elements.visibleCount.textContent = `${count} of ${state.companies.length}`;
  elements.activeSummary.textContent = `${count} of ${state.companies.length} companies match the current filters.`;
}

function renderActiveFilterChips() {
  const chips = [];
  const labels = {
    search: "Search",
    businessType: "Business type",
    subType: "Sub-type",
    tag: "Field tag",
    country: "Country"
  };

  Object.entries(state.filters).forEach(([key, value]) => {
    if (value.trim()) {
      chips.push([key, `${labels[key]}: ${value}`]);
    }
  });

  elements.activeFilters.replaceChildren();
  if (!chips.length) {
    return;
  }

  chips.forEach(([key, label]) => {
    const chip = createElement("span", { className: "filter-chip" });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.setAttribute("aria-label", `Remove ${label}`);
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      state.filters[key] = "";
      applyFilters();
      elements.quickSearch.focus();
    });
    chip.append(document.createTextNode(label), remove);
    elements.activeFilters.append(chip);
  });
}

function renderLegend() {
  const filteredCounts = countBy(state.filteredCompanies, (company) => company.business_type);
  const businessTypes = uniqueSorted(state.companies.map((company) => company.business_type));
  elements.legend.replaceChildren();
  businessTypes.forEach((businessType) => {
    const item = createElement("span", { className: "legend-item" });
    const swatch = createElement("span", { className: "legend-swatch" });
    swatch.style.background = color(businessType);
    const count = filteredCounts.get(businessType) || 0;
    item.classList.toggle("legend-item--muted", count === 0);
    item.append(swatch, document.createTextNode(`${businessType} (${count})`));
    elements.legend.append(item);
  });
}

function renderCategoryGrid() {
  const totalCounts = countBy(state.companies, (company) => company.business_type);
  const filteredCounts = countBy(state.filteredCompanies, (company) => company.business_type);
  const businessTypes = uniqueSorted(state.companies.map((company) => company.business_type));
  elements.categoryGrid.replaceChildren();

  businessTypes.forEach((businessType) => {
    const button = createElement("button", { className: "category-card-button", text: "" });
    button.type = "button";
    const filteredCount = filteredCounts.get(businessType) || 0;
    const totalCount = totalCounts.get(businessType) || 0;
    if (state.filters.businessType === businessType) button.classList.add("is-active");
    if (filteredCount === 0) button.classList.add("is-dimmed");
    button.addEventListener("click", () => {
      state.filters.businessType = state.filters.businessType === businessType ? "" : businessType;
      state.filters.subType = "";
      applyFilters();
      elements.vizHeading.focus();
    });

    const head = createElement("div", { className: "category-head" });
    const badge = createElement("span", { className: "category-badge", text: businessType.charAt(0) });
    badge.style.background = color(businessType);
    head.append(createElement("strong", { text: businessType }), badge);
    button.append(
      head,
      createElement("p", { className: "category-meta", text: businessTypeMeta(businessType) }),
      createElement("span", { className: "category-count", text: `${filteredCount} shown • ${totalCount} total` })
    );
    elements.categoryGrid.append(button);
  });
}

function businessTypeMeta(value) {
  const map = {
    AI: "Research & platforms",
    "Big Tech": "Scale product ecosystems",
    "Cloud and Infrastructure": "Infra & cloud platforms",
    "Developer Tools": "Builders and workflows",
    Fintech: "Payments & finance tech",
    "Mobility and Logistics": "Real-time networks",
    "Enterprise Software": "Business platforms",
    "Health and Bio": "Clinical & genomics",
    "Semiconductors and Compute": "Accelerated compute"
  };
  return map[value] || "Top technology companies";
}

function isChart() {
  return state.viewMode === "radial" || state.viewMode === "treemap";
}

function updateViewModeUI() {
  const isRadial = state.viewMode === "radial";
  const isTreemap = state.viewMode === "treemap";
  const isStudy = state.viewMode === "study";
  elements.compareTools.hidden = state.viewMode !== "compare";
  elements.studyTools.hidden = !isStudy;
  elements.storage.hidden = !isStudy || !elements.storage.textContent;
  if (!isChart()) elements.chartStatus.hidden = true;
  elements.modeIndicator.textContent = isRadial ? "◎" : "▦";
  elements.modeLabel.textContent = isRadial ? "Radial" : isTreemap ? "Treemap" : isStudy ? "Study links" : "Compare";
  elements.vizHeading.textContent = "Company explorer";
  elements.vizSubtitle.textContent = isStudy
    ? "Browse official sources and track your reading."
    : isRadial
    ? "Interactive radial tree • Click nodes to explore"
    : isTreemap
      ? "Interactive treemap • Click tiles to explore"
      : "Sortable compare table • Scan and compare companies quickly";
  elements.vizHelper.textContent = isStudy
    ? "Export a Markdown checklist, tick links with [x], then import it here. Checks apply across filters and never clear earlier reviews."
    : isRadial || isTreemap
    ? "Click on any category or company node to see detailed information."
    : "Select a row to inspect details. Use ↑ and ↓ to move between rows, or pick companies to study together.";
  viewButtons.forEach((button) => {
    const active = button.dataset.viewMode === state.viewMode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const zoomDisabled = !isRadial;
  elements.zoomIn.disabled = zoomDisabled;
  elements.zoomOut.disabled = zoomDisabled;
  elements.fitView.disabled = !isRadial;
  elements.fitView.parentElement.hidden = !isRadial;
}

function loadCharts() {
  if (loadingCharts) return;
  loadingCharts = true;
  const script = document.createElement("script");
  script.src = "https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js";
  function finish() {
    loadingCharts = false;
    if (window.d3) {
      if (isChart()) renderVisualization(state.currentRoot);
      return;
    }
    script.remove();
    if (isChart()) {
      state.viewMode = "compare";
      updateViewModeUI();
      elements.chartStatus.hidden = false;
      elements.chartStatus.textContent = "Charts could not load. Use the table or select a chart to retry.";
      syncUrl();
      renderCompareTable();
    }
  }
  script.onload = script.onerror = finish;
  document.head.append(script);
}

function renderVisualization(root) {
  hideTooltip();
  if (!state.companies.length) return;
  if (state.viewMode === "study") {
    renderStudy(state.studyPage);
    return;
  }
  if (state.viewMode === "compare") {
    renderCompareTable();
    return;
  }
  elements.chartStatus.hidden = true;
  if (!window.d3) {
    renderEmptyVisualization("Loading chart… You can also choose Compare.");
    loadCharts();
    return;
  }
  if (!root) root = state.currentRoot = buildHierarchy(state.filteredCompanies);
  if (state.viewMode === "radial") {
    renderRadialTree(root);
  } else if (state.viewMode === "treemap") {
    renderTreemap(root);
  }
}

function refreshReviews() {
  loadReviews();
  if (lastReview) {
    lastReview.urls = lastReview.urls.filter(url => reviewed.has(url) === lastReview.checked);
    if (!lastReview.urls.length) {
      lastReview = null;
      if (document.activeElement === elements.undo) elements.unread.focus();
      elements.undo.hidden = true;
    }
  }
  if (state.viewMode !== "study" || !state.companies.length) return;
  const active = document.activeElement;
  const card = active.closest(".study-links article");
  const focusIndex = card ? Array.from(card.parentNode.children).indexOf(card) : -1;
  const selector = active.matches("input") ? "input" : active.matches(".study-link") ? ".study-link"
    : active.matches(".pick-company") ? ".pick-company" : "h3 a";
  renderStudy(state.studyPage);
  if (card && active.isConnected) {
    if (active !== document.activeElement) active.focus({ preventScroll: true });
  } else if (card) {
    const controls = elements.visualizationHost.querySelectorAll(`.study-links ${selector}`);
    (controls[focusIndex] || controls[controls.length - 1] || elements.unread).focus({ preventScroll: true });
  }
}

function indexStudyLinks(companies) {
  const labels = new Map([["engineering", "Engineering"], ["ai", "AI & research"], ["careers", "Careers"]]);
  for (const key of [...sources.keys(), "all"]) studyIndex.set(key, []);
  for (const company of [...companies].sort((a, b) => a.name.localeCompare(b.name))) {
    const unique = new Map();
    for (const [key, field] of sources) {
      const url = company[field];
      if (!url) continue;
      const source = labels.get(key);
      studyIndex.get(key).push({ company, url, source });
      // A company may publish engineering and AI posts on the same blog.
      unique.set(url, unique.has(url) ? `${unique.get(url)} + ${source}` : source);
    }
    for (const [url, source] of unique) studyIndex.get("all").push({ company, url, source });
  }
}

function studyItems() {
  const companies = new Set(state.filteredCompanies);
  return (studyIndex.get(elements.source.value) || []).filter(item => companies.has(item.company));
}

function showStudyItem({ url }) {
  return !elements.unread.checked || !reviewed.has(url);
}

function recordReview(urls, checked, label) {
  const changed = saveReviews(urls, checked);
  if (changed.length) {
    lastReview = { urls: changed, checked, imported: !label };
    elements.undo.textContent = label ? `Undo: ${label}` : "Undo import";
    elements.undo.hidden = false;
  }
  return changed.length;
}

async function importStudy() {
  const file = elements.studyFile.files[0];
  if (!file) return;
  elements.studyFile.value = "";
  if (file.size > 1024 * 1024) {
    elements.notice.textContent = "Choose a checklist up to 1 MiB.";
    return;
  }
  elements.importChecks.disabled = true;
  let text;
  try {
    text = await file.text();
  } catch {
    elements.notice.textContent = "Could not read this checklist. Choose another file.";
    return;
  } finally {
    elements.importChecks.disabled = false;
  }
  const known = new Set(studyIndex.get("all").map(item => item.url));
  const checked = new Set();
  const lines = text.split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    if (!/^\s*[-*] \[x\]/i.test(line)) continue;
    const link = /^\s*[-*] \[x\]\s+\[[^\]]+\]\((?:<([^>]+)>|([^\s)]+))\)/i.exec(line);
    const url = link && (link[1] || link[2]);
    if (!known.has(url)) {
      elements.notice.textContent = `Check the resource on line ${i + 1}. No reviews changed.`;
      return;
    }
    checked.add(url);
  }
  if (!checked.size) {
    elements.notice.textContent = "No checked links found. Mark a link with [x] in an exported list.";
    return;
  }
  const added = recordReview(checked, true);
  elements.notice.textContent = added
    ? `Imported ${added} new ${added === 1 ? "review" : "reviews"} across all sources.`
    : "All checked links were already reviewed.";
  refreshReviews();
}

function studyCard(item) {
  const { company, url, source } = item;
  const card = createElement("article");
  const title = createElement("h3");
  const profile = createElement("a", { text: company.name });
  profile.id = `profile-study-${company.id}-${source.split(" ")[0].toLowerCase()}`;
  profile.href = companyPageUrl(company.id);
  title.append(profile);
  const domain = new URL(url).hostname.replace(/^www\./, "");
  const link = createElement("a", { className: "study-link", text: `${source} · ${domain} ↗` });
  link.href = url;
  link.rel = "noreferrer";
  link.target = "_blank";
  link.setAttribute("aria-label", `${company.name}: ${source}, opens in a new tab`);
  const label = createElement("label");
  const check = document.createElement("input");
  check.type = "checkbox";
  check.setAttribute("aria-label", `Reviewed ${company.name} ${source}`);
  check.onchange = () => {
    const index = Array.from(card.parentNode.children).indexOf(card);
    elements.notice.textContent = "";
    recordReview([url], check.checked, `${company.name} · ${source}`);
    renderStudy(state.studyPage);
    if (!card.isConnected) {
      const checks = elements.visualizationHost.querySelectorAll(".study-links input");
      (checks[index] || checks[checks.length - 1] || elements.undo).focus();
    }
  };
  label.append(check, " Reviewed");
  const pick = pickButton(company);
  card.append(title, createElement("p", { text: company.tags.join(" · ") }), link, label, pick);
  return { card, check, pick };
}

function renderStudy(page = 1) {
  radialScene = null;
  updateBreadcrumb();
  const items = studyItems();
  const visible = items.filter(showStudyItem);
  const size = studyPageSize;
  const pages = Math.max(1, Math.ceil(visible.length / size));
  const current = Math.min(page, pages);
  state.studyPage = current;
  syncUrl();
  const start = (current - 1) * size;
  const done = items.filter(({ url }) => reviewed.has(url)).length;
  elements.progress.max = items.length || 1;
  elements.progress.value = done;
  elements.resume.disabled = done === items.length;
  elements.studySummary.textContent = `${done} of ${items.length} reviewed · ${visible.length} to export`;
  elements.export.disabled = !visible.length;
  if (!visible.length) {
    renderEmptyVisualization(items.length
      ? "All links reviewed. Turn off Hide reviewed to revisit them."
      : "No links for this source. Try another source or remove a filter.");
    return;
  }
  const cards = visible.slice(start, start + size).map(item => {
    item.controls ??= studyCard(item);
    const { card, check, pick } = item.controls;
    check.checked = reviewed.has(item.url);
    syncPickButton(pick);
    return card;
  });
  const existing = elements.visualizationHost.querySelector(".study-links");
  const pagination = `${current}/${pages}`;
  if (existing?.dataset.pagination === pagination && existing.children.length === cards.length &&
      cards.every((card, index) => existing.children[index] === card)) return;
  const list = createElement("div", { className: "study-links" });
  list.dataset.pagination = pagination;
  list.append(...cards);
  elements.visualizationHost.replaceChildren(list);
  if (pages > 1) {
    const navigation = createElement("div", { className: "study-pages" });
    function pageButton(label, target) {
      const button = createElement("button", { className: "secondary-button secondary-button--small", text: label });
      button.type = "button";
      button.disabled = target < 1 || target > pages;
      button.onclick = () => {
        renderStudy(target);
        const first = elements.visualizationHost.querySelector("h3 a");
        first.focus({ preventScroll: true });
        elements.studyTools.scrollIntoView({ block: "start" });
      };
      return button;
    }
    navigation.append(pageButton("Previous", current - 1), `Page ${current} of ${pages}`, pageButton("Next", current + 1));
    elements.visualizationHost.append(navigation);
  }
}

function exportStudy() {
  const lines = [`# ${elements.source.selectedOptions[0].textContent}`, ""];
  for (const { company, url, source } of studyItems().filter(showStudyItem)) {
    lines.push(`- [${reviewed.has(url) ? "x" : " "}] [${company.name} · ${source}](<${url}>) — ${company.tags.join(", ")}`);
  }
  const download = document.createElement("a");
  download.href = URL.createObjectURL(new Blob([lines.join("\n") + "\n"], { type: "text/markdown" }));
  download.download = `companies-${elements.source.value}.md`;
  download.click();
  setTimeout(() => URL.revokeObjectURL(download.href), 1000);
}

function exportComparison() {
  const fields = [
    ...columns.filter(([key]) => key !== "actions"),
    ["ceo", "CEO"], ["tags", "Field tags"], ["website_url", "Website"],
    ["engineering_blog_url", "Engineering blog"], ["ai_blog_url", "AI & research"],
    ["careers_url", "Careers"], ["last_verified_at", "Last verified"]
  ];
  const rows = [fields.map(([, label]) => label)];
  for (const company of getSortedCompanies()) {
    rows.push(fields.map(([key]) => Array.isArray(company[key]) ? company[key].join("; ") : company[key]));
  }
  const quote = value => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const csv = rows.map(row => row.map(quote).join(",")).join("\r\n");
  const download = document.createElement("a");
  download.href = URL.createObjectURL(new Blob(["\ufeff", csv, "\r\n"], { type: "text/csv;charset=utf-8" }));
  download.download = "company-comparison.csv";
  download.click();
  setTimeout(() => URL.revokeObjectURL(download.href), 1000);
}

function renderCompareTable() {
  radialScene = null;
  elements.sort.value = state.sortKey;
  elements.direction.textContent = state.sortDirection === "asc" ? "Ascending ↑" : "Descending ↓";
  elements.exportCsv.disabled = !state.filteredCompanies.length;
  elements.exportCsv.textContent = `Download CSV (${state.filteredCompanies.length})`;
  elements.visualizationHost.replaceChildren();
  if (!state.filteredCompanies.length) {
    renderEmptyVisualization("No companies match the current filters.");
    elements.breadcrumb.textContent = "No matches";
    return;
  }

  const wrapper = createElement("div", { className: "compare-table-wrap" });
  const table = createElement("table", { className: "compare-table" });
  table.setAttribute("aria-label", "Compare companies");
  const thead = document.createElement("thead");
  const tbody = document.createElement("tbody");
  const headerRow = document.createElement("tr");

  columns.forEach(([key, label]) => {
    const th = document.createElement("th");
    if (key !== "actions") {
      const button = createElement("button", { className: "table-sort-button", text: label });
      button.type = "button";
      button.dataset.sort = key;
      button.addEventListener("click", () => {
        toggleSort(key);
        elements.visualizationHost.querySelector(`[data-sort="${key}"]`).focus();
      });
      th.setAttribute("aria-sort", state.sortKey === key ? (state.sortDirection === "asc" ? "ascending" : "descending") : "none");
      if (state.sortKey === key) {
        button.append(document.createTextNode(state.sortDirection === "asc" ? " ↑" : " ↓"));
        button.setAttribute("aria-pressed", "true");
      }
      th.append(button);
    } else {
      th.textContent = label;
    }
    headerRow.append(th);
  });

  thead.append(headerRow);

  getSortedCompanies().forEach((company) => {
    const cached = compareRows.get(company);
    if (cached) {
      syncPickButton(cached.querySelector(".pick-company"));
      tbody.append(cached);
      return;
    }
    const row = document.createElement("tr");
    compareRows.set(company, row);
    row.dataset.companyId = company.id;
    row.addEventListener("click", () => {
      state.selectedCompanyId = company.id;
      renderDetails();
      renderRelatedCompanies();
      updateCompareSelectionState();
      updateBreadcrumb();
    });
    row.tabIndex = 0;
    row.setAttribute("role", "row");
    row.addEventListener("keydown", (event) => {
      if (event.target !== row) return;
      if (["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
        event.preventDefault();
        const target = event.key === "Home" ? row.parentElement.firstElementChild
          : event.key === "End" ? row.parentElement.lastElementChild
          : event.key === "ArrowUp" ? row.previousElementSibling : row.nextElementSibling;
        target?.focus();
        return;
      }
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        row.click();
      }
    });

    row.append(
      compareCell(company.name, `compare-company-cell`),
      compareCell(company.business_type),
      compareCell(company.sub_type[0]),
      compareCell(company.country),
      compareCell(company.hq_city),
      compareCell(String(company.founded_year)),
      compareCell(company.employee_count_bucket)
    );
    row.firstElementChild.append(pickButton(company));
    for (let i = 1; i < row.cells.length; i++) row.cells[i].dataset.label = columns[i][1];

    const actionCell = document.createElement("td");
    const actions = createElement("div", { className: "compare-row-actions" });
    const pageLink = document.createElement("a");
    pageLink.id = `profile-compare-${company.id}`;
    pageLink.href = companyPageUrl(company.id);
    pageLink.className = "pill";
    pageLink.textContent = "Profile";
    pageLink.setAttribute("aria-label", `Profile: ${company.name}`);
    pageLink.addEventListener("click", (event) => event.stopPropagation());
    const siteLink = document.createElement("a");
    siteLink.href = company.website_url;
    siteLink.target = "_blank";
    siteLink.rel = "noreferrer";
    siteLink.className = "pill";
    siteLink.textContent = "Website";
    siteLink.setAttribute("aria-label", `Website: ${company.name} (opens in a new tab)`);
    siteLink.addEventListener("click", (event) => event.stopPropagation());
    actions.append(pageLink, siteLink);
    actionCell.append(actions);
    row.append(actionCell);
    tbody.append(row);
  });

  table.append(thead, tbody);
  wrapper.append(table);
  elements.visualizationHost.append(wrapper);
  updateCompareSelectionState();
  updateBreadcrumb();
}

function updateCompareSelectionState() {
  if (state.viewMode !== "compare") return;
  const rows = elements.visualizationHost.querySelectorAll("tbody tr[data-company-id]");
  rows.forEach((row) => {
    const selected = row.dataset.companyId === state.selectedCompanyId;
    row.classList.toggle("compare-row--selected", selected);
    row.setAttribute("aria-selected", String(selected));
  });
}

function compareCell(value, className = "") {
  const cell = document.createElement("td");
  if (className) cell.className = className;
  cell.textContent = value;
  return cell;
}

function toggleSort(key) {
  if (state.sortKey === key) {
    state.sortDirection = state.sortDirection === "asc" ? "desc" : "asc";
  } else {
    state.sortKey = key;
    state.sortDirection = key === "founded_year" ? "desc" : "asc";
  }
  renderVisualization(state.currentRoot);
  syncUrl();
}

function getSortedCompanies() {
  const items = [...state.filteredCompanies];
  const direction = state.sortDirection === "asc" ? 1 : -1;
  items.sort((left, right) => {
    const leftValue = sortableValue(left, state.sortKey);
    const rightValue = sortableValue(right, state.sortKey);
    if (leftValue < rightValue) return -1 * direction;
    if (leftValue > rightValue) return 1 * direction;
    return left.name.localeCompare(right.name);
  });
  return items;
}

function sortableValue(company, key) {
  if (key === "sub_type") return company.sub_type[0];
  if (key === "employee_count_bucket") {
    const bucket = company.employee_count_bucket.toLowerCase();
    return parseFloat(bucket) * (bucket.includes("k") ? 1000 : 1);
  }
  return company[key] ?? "";
}

function renderEmptyVisualization(message) {
  const empty = createElement("div", { className: "empty-state", text: message });
  empty.style.padding = "1rem";
  elements.visualizationHost.replaceChildren(empty);
}

function renderTreemap(root) {
  radialScene = null;
  elements.visualizationHost.replaceChildren();
  if (!state.filteredCompanies.length) {
    renderEmptyVisualization("No companies match the current filters.");
    elements.breadcrumb.textContent = "No matches";
    return;
  }

  const width = elements.visualizationHost.clientWidth || 960;
  const height = Math.max(480, Math.min(740, Math.round(width * 0.6)));
  d3.treemap().size([width, height]).paddingOuter(8).paddingTop((node) => (node.depth < 2 ? 30 : 18)).paddingInner(4)(root);
  const svg = d3.create("svg").attr("viewBox", [0, 0, width, height]).attr("role", "presentation");
  const group = svg.append("g");
  const nodes = group
    .selectAll("g")
    .data(root.descendants().filter((node) => node.depth > 0))
    .join("g")
    .attr("class", (node) => `node ${node.children ? "node--branch" : "node--leaf"} ${node.data.companyId === state.selectedCompanyId ? "node--selected" : ""}`)
    .attr("transform", (node) => `translate(${node.x0},${node.y0})`)
    .attr("tabindex", 0)
    .attr("role", "button")
    .attr("aria-label", (node) => nodeAriaLabel(node))
    .style("cursor", "pointer")
    .on("click", (_, node) => handleNodeClick(node))
    .on("keydown", (event, node) => keyboardSelect(event, node))
    .on("mousemove", (event, node) => showTooltip(event, node))
    .on("focus", (event, node) => showTooltip(event, node))
    .on("blur", hideTooltip)
    .on("mouseleave", hideTooltip);

  nodes
    .append("rect")
    .attr("width", (node) => Math.max(0, node.x1 - node.x0))
    .attr("height", (node) => Math.max(0, node.y1 - node.y0))
    .attr("rx", 14)
    .attr("fill", (node) => color(resolveBusinessType(node)))
    .attr("opacity", (node) => (node.children ? 0.76 - node.depth * 0.06 : 0.94));

  nodes.each(function drawLabels(node) {
    const nodeGroup = d3.select(this);
    const widthAvailable = node.x1 - node.x0;
    const heightAvailable = node.y1 - node.y0;
    if (widthAvailable < 92 || heightAvailable < 42) return;
    const title = nodeGroup.append("text").attr("x", 12).attr("y", 22).attr("font-size", node.children ? 14 : 12.5).attr("font-weight", node.children ? 700 : 600);
    wrapText(title, node.data.name, widthAvailable - 18, 1);
    if (!node.children && heightAvailable > 72) {
      nodeGroup.append("text").attr("x", 12).attr("y", 44).attr("font-size", 11).attr("fill-opacity", 0.82).text(`${node.data.company.country} · ${node.data.company.sub_type[0]}`);
    }
  });

  updateBreadcrumb();
  elements.visualizationHost.appendChild(svg.node());
}

function renderRadialTree(root) {
  if (!state.filteredCompanies.length) {
    radialScene = null;
    elements.visualizationHost.replaceChildren();
    renderEmptyVisualization("No companies match the current filters.");
    elements.breadcrumb.textContent = "No matches";
    return;
  }

  const width = elements.visualizationHost.clientWidth || 960;
  const height = Math.max(540, Math.min(780, Math.round(width * 0.76)));
  const outerRadius = Math.min(width, height) / 2 - 58;
  const layoutRoot = root.copy();
  d3.tree().size([2 * Math.PI, outerRadius]).separation((a, b) => (a.parent === b.parent ? 1 : 1.35) / Math.max(a.depth, 1))(layoutRoot);
  const scene = ensureRadialScene();
  const transitionDuration = radialMotionDuration(scene.initialRender);
  const transition = transitionDuration ? d3.transition().duration(transitionDuration).ease(d3.easeCubicOut) : null;
  const svg = scene.svg;
  svg.attr("viewBox", [-width / 2, -height / 2, width, height]);

  const group = scene.group;
  interruptRadialScene(scene);
  applyMaybeTransition(group, transition).attr("transform", `scale(${state.radialScale})`);

  const maxDepth = d3.max(layoutRoot.descendants(), (node) => node.depth) || 1;
  const rings = d3.range(1, maxDepth + 1).map((depth) => ({ depth, radius: (outerRadius / maxDepth) * depth }));
  const selectedPathKeys = getSelectedPathKeys(layoutRoot);
  const hasSelection = selectedPathKeys.size > 0;

  const ringJoin = scene.gridLayer
    .selectAll("circle")
    .data(rings, (ring) => ring.depth)
    .join(
      (enter) => enter.append("circle").attr("class", (ring) => `radial-guide-ring radial-guide-ring--depth-${ring.depth}`).attr("r", 0),
      (update) => update,
      (exit) => applyMaybeTransition(exit, transition).attr("opacity", 0).remove()
    )
    .attr("class", (ring) => `radial-guide-ring radial-guide-ring--depth-${ring.depth}`);
  applyMaybeTransition(ringJoin, transition).attr("r", (ring) => ring.radius).attr("opacity", 1);

  const axisJoin = scene.axisLayer
    .selectAll("line")
    .data(layoutRoot.children ?? [], (node) => nodeKey(node))
    .join(
      (enter) => enter.append("line").attr("class", "radial-axis").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 0),
      (update) => update,
      (exit) => applyMaybeTransition(exit, transition).attr("opacity", 0).remove()
    );
  applyMaybeTransition(axisJoin, transition)
    .attr("x1", 0)
    .attr("y1", 0)
    .attr("x2", (node) => Math.cos(node.x - Math.PI / 2) * (outerRadius + 10))
    .attr("y2", (node) => Math.sin(node.x - Math.PI / 2) * (outerRadius + 10))
    .attr("opacity", 1);

  applyMaybeTransition(scene.hubGlow, transition).attr("r", Math.max(outerRadius * 0.18, 54));
  scene.hubLabel.text(centerHubLabel(root));

  const linkJoin = scene.linkLayer
    .selectAll("path")
    .data(layoutRoot.links(), (link) => linkKey(link))
    .join(
      (enter) => enter.append("path").attr("class", (link) => `radial-link radial-link--depth-${link.target.depth}`).attr("opacity", 0),
      (update) => update,
      (exit) => applyMaybeTransition(exit, transition).attr("opacity", 0).remove()
    )
    .attr(
      "class",
      (link) =>
        `radial-link radial-link--depth-${link.target.depth} ${
          selectedPathKeys.has(nodeKey(link.target)) ? "radial-link--selected-path" : ""
        } ${hasSelection && !selectedPathKeys.has(nodeKey(link.target)) ? "radial-link--dimmed" : ""}`
    );
  applyMaybeTransition(linkJoin, transition).attr("d", d3.linkRadial().angle((d) => d.x).radius((d) => d.y)).attr("opacity", 1);

  const nodes = scene.nodeLayer
    .selectAll("g")
    .data(layoutRoot.descendants().filter((node) => node.depth > 0), (node) => joinKey(node))
    .join(
      (enter) => {
        const nodeEnter = enter.append("g").attr("transform", "rotate(0) translate(0,0)").attr("opacity", 0);
        nodeEnter.append("circle").attr("class", "radial-node-halo");
        nodeEnter.append("circle").attr("class", "radial-node-core");
        nodeEnter.append("text").attr("class", "radial-label").attr("dy", "0.31em");
        return nodeEnter;
      },
      (update) => update,
      (exit) => applyMaybeTransition(exit, transition).attr("opacity", 0).remove()
    )
    .attr(
      "class",
      (node) =>
        `radial-node radial-node--depth-${node.depth} ${node.children ? "node--branch" : "node--leaf"} ${
          node.data.companyId === state.selectedCompanyId ? "radial-node--selected" : ""
        } ${selectedPathKeys.has(nodeKey(node)) ? "radial-node--selected-path" : ""} ${
          hasSelection && !selectedPathKeys.has(nodeKey(node)) ? "radial-node--dimmed" : ""
        }`
    )
    .attr("transform", (node) => `rotate(${(node.x * 180) / Math.PI - 90}) translate(${node.y},0)`)
    .attr("tabindex", 0)
    .attr("role", "button")
    .attr("aria-label", (node) => nodeAriaLabel(node))
    .style("cursor", "pointer")
    .on("click", (_, node) => handleNodeClick(node))
    .on("keydown", (event, node) => keyboardSelect(event, node))
    .on("mousemove", (event, node) => showTooltip(event, node))
    .on("focus", (event, node) => showTooltip(event, node))
    .on("blur", hideTooltip)
    .on("mouseleave", hideTooltip);

  applyMaybeTransition(nodes, transition)
    .attr("transform", (node) => radialNodeTransform(node))
    .attr("opacity", 1);

  applyMaybeTransition(nodes.select(".radial-node-halo"), transition)
    .attr("r", (node) => haloRadius(node))
    .attr("fill", (node) => color(resolveBusinessType(node)))
    .attr("opacity", (node) => haloOpacity(node));

  applyMaybeTransition(nodes.select(".radial-node-core"), transition)
    .attr("r", (node) => coreRadius(node))
    .attr("fill", (node) => nodeFill(node))
    .attr("filter", (node) => (node.depth <= 1 || node.data.companyId === state.selectedCompanyId ? "url(#radial-node-glow)" : null));

  const labelSelection = nodes.select(".radial-label")
    .attr(
      "class",
      (node) =>
        `radial-label radial-label--depth-${node.depth} ${
          node.data.companyId === state.selectedCompanyId ? "radial-label--selected" : ""
        } ${selectedPathKeys.has(nodeKey(node)) ? "radial-label--selected-path" : ""} ${
          hasSelection && !selectedPathKeys.has(nodeKey(node)) ? "radial-label--dimmed" : ""
        }`
    )
    .attr("x", (node) => (node.x < Math.PI ? 11 : -11))
    .attr("text-anchor", (node) => (node.x < Math.PI ? "start" : "end"))
    .attr("transform", (node) => (node.x >= Math.PI ? "rotate(180)" : null))
    .attr("font-weight", (node) => (node.children ? 680 : 440))
    .text((node) => radialLabel(node));
  applyMaybeTransition(labelSelection, transition)
    .attr("opacity", (node) => (shouldRenderLabel(node) ? 1 : 0));

  updateBreadcrumb();
  elements.visualizationHost.appendChild(svg.node());
  scene.initialRender = false;
}

function shouldShowCompanyLabels() {
  return state.filteredCompanies.length <= 28 || Object.values(state.filters).some(Boolean);
}

function shouldRenderLabel(node) {
  return node.depth < 3 || shouldShowCompanyLabels() || node.data.companyId === state.selectedCompanyId;
}

function keyboardSelect(event, node) {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    handleNodeClick(node);
  }
}

function resolveBusinessType(node) {
  const ancestor = node.ancestors().find((item) => item.depth === 1);
  return ancestor?.data?.name ?? "Other";
}

function coreRadius(node) {
  if (node.depth === 1) return 8;
  if (node.depth === 2) return 5.2;
  return node.data.companyId === state.selectedCompanyId ? 4.8 : 3.2;
}

function haloRadius(node) {
  return coreRadius(node) + (node.depth === 1 ? 8 : node.depth === 2 ? 4.4 : 3.6);
}

function haloOpacity(node) {
  if (node.data.companyId === state.selectedCompanyId) return 0.4;
  if (node.depth === 1) return 0.22;
  if (node.depth === 2) return 0.15;
  return 0.08;
}

function nodeFill(node) {
  const base = d3.color(color(resolveBusinessType(node)));
  if (!base) return color(resolveBusinessType(node));
  if (node.depth === 1) return base.brighter(0.4).formatHex();
  if (node.depth === 2) return base.formatHex();
  return base.copy({ opacity: 1 }).brighter(node.data.companyId === state.selectedCompanyId ? 0.35 : -0.15).formatHex();
}

function radialLabel(node) {
  const maxLength = node.depth === 1 ? 20 : node.depth === 2 ? 18 : 14;
  return trimLabel(node.data.name, maxLength);
}

function trimLabel(value, maxLength) {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

function centerHubLabel(root) {
  return root?.data?.name === "All companies" ? "Companies" : trimLabel(root?.data?.name ?? "Directory", 10);
}

function radialNodeTransform(node) {
  return `rotate(${(node.x * 180) / Math.PI - 90}) translate(${node.y},0)`;
}

function radialMotionDuration(initialRender) {
  if (initialRender) return 0;
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return 0;
  return 180;
}

function applyMaybeTransition(selection, transition) {
  return transition ? selection.transition(transition) : selection;
}

function interruptRadialScene(scene) {
  scene.svg.selectAll("*").interrupt();
}

function ensureRadialScene() {
  const existing = elements.visualizationHost.querySelector('svg[data-radial-scene="true"]');
  if (existing && radialScene) {
    return radialScene;
  }

  elements.visualizationHost.replaceChildren();
  const svg = d3.create("svg").attr("data-radial-scene", "true").attr("role", "presentation");
  const defs = svg.append("defs");
  defs
    .append("filter")
    .attr("id", "radial-node-glow")
    .attr("x", "-60%")
    .attr("y", "-60%")
    .attr("width", "220%")
    .attr("height", "220%")
    .html(`
      <feGaussianBlur stdDeviation="4" result="blur"></feGaussianBlur>
      <feColorMatrix in="blur" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.55 0"></feColorMatrix>
      <feMerge>
        <feMergeNode></feMergeNode>
        <feMergeNode in="SourceGraphic"></feMergeNode>
      </feMerge>
    `);

  const group = svg.append("g");
  const gridLayer = group.append("g").attr("class", "radial-grid");
  const axisLayer = group.append("g").attr("class", "radial-axes");
  const hubLayer = group.append("g").attr("class", "radial-center-hub");
  const hubGlow = hubLayer.append("circle").attr("class", "radial-center-glow").attr("r", 0);
  hubLayer.append("circle").attr("class", "radial-center-ring radial-center-ring--outer").attr("r", 32);
  hubLayer.append("circle").attr("class", "radial-center-ring radial-center-ring--inner").attr("r", 20);
  const hubLabel = hubLayer.append("text").attr("class", "radial-center-label").attr("text-anchor", "middle").attr("dy", "0.34em");
  const linkLayer = group.append("g");
  const nodeLayer = group.append("g");

  elements.visualizationHost.appendChild(svg.node());
  radialScene = { svg, group, gridLayer, axisLayer, hubGlow, hubLabel, linkLayer, nodeLayer, initialRender: true };
  return radialScene;
}

function nodeKey(node) {
  return node
    .ancestors()
    .reverse()
    .map((item) => item.data.name)
    .join(" > ");
}

function joinKey(node) {
  return node.data.companyId ?? nodeKey(node);
}

function linkKey(link) {
  return `${nodeKey(link.source)} -> ${nodeKey(link.target)}`;
}

function getSelectedPathKeys(root) {
  if (!state.selectedCompanyId) return new Set();
  const selectedNode = root.descendants().find((node) => node.data.companyId === state.selectedCompanyId);
  if (!selectedNode) return new Set();
  return new Set(selectedNode.ancestors().map((node) => nodeKey(node)));
}

function updateBreadcrumb() {
  const parts = [elements.picksOnly.checked ? "Picked companies" : "All companies"];
  if (state.filters.businessType) parts.push(state.filters.businessType);
  if (state.filters.subType) parts.push(state.filters.subType);
  const selected = state.companies.find((company) => company.id === state.selectedCompanyId);
  if (selected) {
    if (!state.filters.businessType || state.filters.businessType !== selected.business_type) {
      parts.push(selected.business_type);
    }
    if (!state.filters.subType || state.filters.subType !== selected.sub_type[0]) {
      parts.push(selected.sub_type[0]);
    }
    parts.push(selected.name);
  }
  elements.breadcrumb.textContent = parts.join(" → ");
}

function showTooltip(event, node) {
  const isLeaf = !node.children && node.data.company;
  const meta = isLeaf ? `${node.data.company.business_type} · ${node.data.company.sub_type[0]} · ${node.data.company.country}` : `${node.value} companies`;
  tooltip.replaceChildren();
  tooltip.append(createElement("strong", { text: node.data.name }), createElement("div", { className: "meta-line", text: meta }));
  tooltip.classList.remove("hidden");

  let left = (event.clientX ?? 24) + 14;
  let top = (event.clientY ?? 24) + 14;
  if (event.type === "focus" && event.currentTarget instanceof Element) {
    const rect = event.currentTarget.getBoundingClientRect();
    left = rect.left + rect.width / 2 + 12;
    top = rect.top + 12;
  }

  const maxLeft = window.innerWidth - 280;
  const maxTop = window.innerHeight - 120;
  tooltip.style.left = `${Math.max(12, Math.min(left, maxLeft))}px`;
  tooltip.style.top = `${Math.max(12, Math.min(top, maxTop))}px`;
}

function hideTooltip() {
  tooltip.classList.add("hidden");
}

function handleNodeClick(node) {
  if (!node.children && node.data.companyId) {
    state.selectedCompanyId = node.data.companyId;
    renderDetails();
    renderRelatedCompanies();
    renderVisualization(state.currentRoot);
    return;
  }

  if (node.depth === 1) {
    state.selectedCompanyId = null;
    state.filters.businessType = node.data.name;
    state.filters.subType = "";
    applyFilters();
    return;
  }

  if (node.depth === 2) {
    state.selectedCompanyId = null;
    state.filters.businessType = node.parent.data.name;
    state.filters.subType = node.data.name;
    applyFilters();
  }
}

function renderDetails() {
  syncUrl();
  const company = state.filteredCompanies.find((item) => item.id === state.selectedCompanyId) || state.companies.find((item) => item.id === state.selectedCompanyId);
  elements.clearSelection.disabled = !company;
  elements.inspectSelection.hidden = !company;
  elements.inspectSelection.textContent = company ? `View ${company.name} details` : "View details";
  if (!company) {
    elements.detailsPanel.replaceChildren(createElement("p", { className: "empty-state", text: "Select a company from the visualization to inspect its facts, engineering blogs, and official links." }));
    return;
  }

  const hero = createElement("section", { className: "company-hero" });
  const avatar = createElement("div", { className: "company-avatar", text: initials(company.name) });
  const copy = document.createElement("div");
  copy.append(
    createElement("h3", { text: company.name }),
    createElement("div", { className: "pill-row" }),
    createElement("div", { className: "company-mini-meta" }),
    createElement("p", { className: "company-description", text: company.description_short })
  );
  copy.querySelector(".pill-row").append(createElement("span", { className: "pill", text: `${company.business_type}` }), createElement("span", { className: "pill", text: company.sub_type[0] }));
  copy.querySelector(".company-mini-meta").append(document.createTextNode(`${company.hq_city}, ${company.country}`), document.createTextNode("•"), document.createTextNode(company.website_url.replace(/^https?:\/\//, "").replace(/\/$/, "")));
  hero.append(avatar, copy);

  const facts = createElement("div", { className: "inspector-grid" });
  [["Founded", company.founded_year], ["CEO", company.ceo], ["Employees", company.employee_count_bucket], ["HQ", company.hq_city]].forEach(([label, value]) => {
    const row = createElement("div", { className: "fact-row" });
    row.append(createElement("span", { className: "fact-label", text: label }), createElement("strong", { text: String(value) }));
    facts.append(row);
  });

  const links = createElement("div", { className: "link-list" });
  [[company.website_url, "Website"], [company.engineering_blog_url, "Engineering blog"], [company.ai_blog_url, "AI blog"], [company.careers_url, "Careers"]].forEach(([url, label]) => {
    const link = createLinkChip(url, label);
    if (link) links.append(link);
  });

  const sourceSection = createElement("div", {});
  const sources = createElement("div", { className: "link-list" });
  company.source_urls.forEach((url, index) => {
    const link = createLinkChip(url, `Source ${index + 1}`);
    if (link) sources.append(link);
  });
  sourceSection.append(createElement("h3", { text: "Sources" }), sources, createElement("p", { className: "meta-line", text: `Last verified: ${company.last_verified_at}` }));

  const profileButton = createPrimaryLink(companyPageUrl(company.id), "View Full Profile", { external: false });
  const tags = createElement("div", { className: "tag-list" });
  company.tags.forEach(tag => {
    const link = createElement("a", { className: "tag", text: tag });
    link.href = `?view=study&tag=${encodeURIComponent(tag)}#viz-heading`;
    link.setAttribute("aria-label", `Study companies tagged ${tag}`);
    tags.append(link);
  });

  elements.detailsPanel.replaceChildren(hero, pickButton(company), profileButton, facts, createSection("Official links", links), createSection("Field tags", tags), sourceSection);
}

function renderRelatedCompanies() {
  const selected = state.companies.find((company) => company.id === state.selectedCompanyId);
  elements.relatedCompanies.replaceChildren();
  if (!selected) {
    elements.relatedCompanies.append(createElement("p", { className: "empty-state", text: "Select a company to see related organizations." }));
    return;
  }

  const relatedPool = state.filteredCompanies.length ? state.filteredCompanies : state.companies;
  const related = relatedPool
    .filter((company) => company.id !== selected.id)
    .map((company) => ({
      company,
      score:
        (company.business_type === selected.business_type ? 2 : 0) +
        (company.sub_type[0] === selected.sub_type[0] ? 2 : 0) +
        (company.country === selected.country ? 1 : 0)
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.company.name.localeCompare(b.company.name))
    .slice(0, 5)
    .map((item) => item.company);

  related.forEach((company) => {
    const item = createElement("article", { className: "related-item" });
    const contentButton = document.createElement("button");
    contentButton.type = "button";
    contentButton.addEventListener("click", () => {
      state.selectedCompanyId = company.id;
      renderDetails();
      renderRelatedCompanies();
      renderVisualization(state.currentRoot);
    });
    contentButton.append(createElement("h3", { text: company.name }), createElement("p", { className: "meta-line", text: `${company.sub_type[0]} • ${company.country}` }));
    const pageLink = document.createElement("a");
    pageLink.href = companyPageUrl(company.id);
    pageLink.className = "pill related-page-link";
    pageLink.textContent = "Open page";
    item.append(contentButton, pageLink);
    elements.relatedCompanies.append(item);
  });

  if (!related.length) {
    elements.relatedCompanies.append(createElement("p", { className: "empty-state", text: "No close matches found for the current company." }));
  }
}

function createSection(title, contentNode) {
  const section = document.createElement("section");
  section.append(createElement("h3", { text: title }), contentNode);
  return section;
}

function createPrimaryLink(url, label, { external = true } = {}) {
  if (!url) return createElement("span", { className: "primary-button", text: label });
  const link = document.createElement("a");
  link.className = "primary-button";
  link.href = url;
  if (external) {
    link.target = "_blank";
    link.rel = "noreferrer";
  }
  link.textContent = label;
  return link;
}

function companyPageUrl(companyId) {
  return `companies/${companyId}/`;
}

function createLinkChip(url, label) {
  if (!url) return null;
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noreferrer";
  link.className = "pill";
  link.textContent = label;
  return link;
}

function createElement(tagName, { className = "", text = "" } = {}) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function countBy(items, keyFn) {
  const counts = new Map();
  items.forEach((item) => {
    const key = keyFn(item);
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  return counts;
}

function initials(name) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function nodeAriaLabel(node) {
  if (!node.children && node.data.company) {
    const company = node.data.company;
    return `${company.name}. ${company.business_type}. ${company.sub_type[0]}. ${company.country}. Press Enter for details.`;
  }
  return `${node.data.name}. ${node.value} companies. Press Enter to filter this category.`;
}

function wrapText(textSelection, value, width, maxLines) {
  const words = value.split(/\s+/).filter(Boolean);
  const lines = [];
  let currentLine = [];
  words.forEach((word) => {
    currentLine.push(word);
    const provisional = currentLine.join(" ");
    const temp = textSelection.text(provisional);
    if (temp.node().getComputedTextLength() > width && currentLine.length > 1) {
      currentLine.pop();
      lines.push(currentLine.join(" "));
      currentLine = [word];
    }
  });
  if (currentLine.length) lines.push(currentLine.join(" "));
  textSelection.text(null);
  lines.slice(0, maxLines).forEach((line, index) => {
    textSelection.append("tspan").attr("x", 12).attr("dy", index === 0 ? 0 : 14).text(line);
  });
  if (lines.length > maxLines) {
    textSelection.select("tspan:last-child").text(`${lines[maxLines - 1]}…`);
  }
}

function updateHeroStats(companies) {
  elements.statCompanies.textContent = String(companies.length);
  elements.statBusinessTypes.textContent = String(uniqueSorted(companies.map((company) => company.business_type)).length);
  elements.statCountries.textContent = String(uniqueSorted(companies.map((company) => company.country)).length);
}

async function startDirectory() {
  try {
    await init();
  } catch (error) {
    console.error(error);
    elements.activeSummary.textContent = "Failed to load company data.";
    renderEmptyVisualization("Company data is unavailable.");
    const retry = createElement("button", { className: "secondary-button", text: "Try again" });
    retry.addEventListener("click", () => {
      retry.disabled = true;
      startDirectory();
    });
    elements.visualizationHost.append(retry);
  }
}
startDirectory();
