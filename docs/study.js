// Both generated profiles and the directory use the original catalog URL as the key.
function createReviewStore(note, refresh) {
  const key = "company-study-links-v1";
  const reviewed = new Set();
  let temporary = false;
  function loadReviews() {
    if (temporary) return;
    try {
      const urls = JSON.parse(localStorage.getItem(key) || "[]");
      reviewed.clear();
      if (Array.isArray(urls)) for (const url of urls) {
        if (typeof url === "string") reviewed.add(url);
      }
    } catch { /* The checklist also works in memory. */ }
  }
  function saveReviews(urls, checked) {
    // Merge edits from another page even if its storage event is still queued.
    loadReviews();
    const changed = [];
    for (const url of urls) {
      if (reviewed.has(url) === checked) continue;
      if (checked) reviewed.add(url);
      else reviewed.delete(url);
      changed.push(url);
    }
    if (!changed.length) return changed;
    try {
      localStorage.setItem(key, JSON.stringify([...reviewed]));
    } catch {
      temporary = true;
      note.hidden = false;
      note.textContent = "Storage unavailable. Progress lasts until you leave this page.";
    }
    return changed;
  }
  window.addEventListener("storage", event => {
    if (!event.key || event.key === key) refresh();
  });
  window.addEventListener("pageshow", event => { if (event.persisted) refresh(); });
  return { reviewed, loadReviews, saveReviews };
}

function initCompanyProfile() {
  const back = document.querySelector(".company-breadcrumbs a");
  const from = new URLSearchParams(location.hash.slice(1));
  if (["study", "compare", "radial", "treemap"].includes(from.get("view"))) {
    const target = new URL(back.href);
    target.hash = from.get("return") || "viz-heading";
    from.delete("return");
    target.search = from;
    back.href = target;
    back.textContent = from.get("view") === "study" ? "Back to study links" : "Back to explorer";
    for (const link of document.querySelectorAll(".related-page-card")) link.hash = location.hash;
  }
  const status = document.getElementById("profile-summary");
  const { reviewed, loadReviews, saveReviews } = createReviewStore(
    document.getElementById("profile-storage"), refresh
  );
  const controls = new Map();
  for (const link of document.querySelectorAll(".profile-resources a")) {
    const url = link.getAttribute("href");
    const label = document.createElement("label");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.setAttribute("aria-label", `Reviewed ${link.textContent}`);
    check.onchange = () => {
      saveReviews([url], check.checked);
      update();
    };
    label.append(check, " Reviewed");
    link.after(label);
    controls.set(url, check);
  }
  function update() {
    let done = 0;
    for (const [url, check] of controls) {
      check.checked = reviewed.has(url);
      if (check.checked) done++;
    }
    status.textContent = `${done} of ${controls.size} reviewed`;
  }
  function refresh() {
    loadReviews();
    update();
  }
  refresh();
}

if (document.getElementById("profile-summary")) initCompanyProfile();
