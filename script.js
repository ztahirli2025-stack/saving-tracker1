const $ = (selector) => document.querySelector(selector);
const money = (n) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const formatDate = (iso) =>
  new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}
let goals = [];
let openGoalId = null;
let editingId = null;
const saved = (goal) => goal.deposits.reduce((sum, d) => sum + d.amount, 0);
const percent = (goal) =>
  Math.min(100, Math.floor((saved(goal) / goal.target) * 100));
const isDone = (goal) => saved(goal) >= goal.target;
function save() {
  localStorage.setItem("goals", JSON.stringify(goals));
}
function shiftDates(list) {
  const now = new Date();
  const diff = now.getFullYear() * 12 + now.getMonth() - (2026 * 12 + 2);
  const shift = (text) => {
    const d = new Date(text);
    d.setUTCMonth(d.getUTCMonth() + diff);
    return d.toISOString();
  };
  list.forEach((g) => {
    g.createdAt = shift(g.createdAt);
    if (g.deadline) g.deadline = shift(g.deadline).slice(0, 10);
    g.deposits.forEach((d) => (d.createdAt = shift(d.createdAt)));
  });
  return list;
}
async function init() {
  const stored = localStorage.getItem("goals");
  if (stored) {
    goals = JSON.parse(stored);
  } else {
    const response = await fetch("data.json");
    const data = await response.json();
    goals = shiftDates(data.goals);
    save();
  }
  render();
}
function render() {
  const goal = goals.find((g) => g.id === openGoalId);
  $("#dashboard").hidden = Boolean(goal);
  $("#detail").hidden = !goal;
  if (goal) return renderDetail(goal);
  $("#totalSaved").textContent = money(
    goals.reduce((sum, g) => sum + saved(g), 0)
  );
  $("#doneCount").textContent = goals.filter(isDone).length;
  $("#activeCount").textContent = goals.filter((g) => !isDone(g)).length;
  renderChart();
  renderGoals();
}
function progressBar(p) {
  return `<div class="track" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><div class="fill" style="width:${p}%"></div></div>`;
}
function renderChart() {
  const now = new Date();
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({
      key: d.getFullYear() + "-" + d.getMonth(),
      label: d.toLocaleString("en-US", { month: "short" }),
      sum: 0,
    });
  }
  goals.forEach((g) =>
    g.deposits.forEach((dep) => {
      const d = new Date(dep.createdAt);
      const month = months.find(
        (m) => m.key === d.getFullYear() + "-" + d.getMonth()
      );
      if (month) month.sum += dep.amount;
    })
  );
  const max = Math.max(...months.map((m) => m.sum), 1);
  $("#chart").innerHTML = months
    .map(
      (m) => `<div class="col">
        <div class="barwrap"><div class="b" style="height:${
          (m.sum / max) * 100
        }%"></div></div>
        <span>${money(m.sum).replace(".00", "")}</span><span>${m.label}</span>
      </div>`
    )
    .join("");
}
const filters = {
  all: () => true,
  progress: (g) => saved(g) > 0 && !isDone(g),
  done: isDone,
  new: (g) => saved(g) === 0,
};
const sorters = {
  recent: (a, b) => b.createdAt.localeCompare(a.createdAt),
  deadline: (a, b) =>
    (a.deadline || "9999").localeCompare(b.deadline || "9999"),
  progress: (a, b) => percent(b) - percent(a),
  amount: (a, b) => saved(b) - saved(a),
  name: (a, b) => a.name.localeCompare(b.name),
};
function renderGoals() {
  const list = goals
    .filter(filters[$("#filter").value])
    .sort(sorters[$("#sort").value]);
  if (goals.length === 0) {
    $(
      "#goals"
    ).innerHTML = `<div class="empty"><p>You have no savings goals yet.</p><button class="btn" data-new>Create your first goal</button></div>`;
    return;
  }
  if (list.length === 0) {
    $(
      "#goals"
    ).innerHTML = `<div class="empty"><p>No goals match this filter.</p></div>`;
    return;
  }
  $("#goals").innerHTML = list
    .map((g) => {
      const p = percent(g);
      return `<button class="card ${isDone(g) ? "done" : ""}" data-id="${g.id}">
        <span class="card-top"><span>${escapeHtml(g.name)}</span>${
        isDone(g) ? '<span class="tag">COMPLETE</span>' : ""
      }</span>
        <span class="pct">${p}%</span>
        ${progressBar(p)}
        <small>${money(saved(g))} of ${money(g.target)} • ${
        g.deadline ? "Due " + formatDate(g.deadline) : "No deadline"
      }</small>
      </button>`;
    })
    .join("");
}
function renderDetail(goal) {
  const p = percent(goal);
  const total = saved(goal);
  if (isDone(goal)) {
    $("#detailBox").innerHTML = `
      <div class="detail-top"><h1>${escapeHtml(
        goal.name
      )}</h1><span class="tag">GOAL COMPLETE</span></div>
      <span class="pct" style="color:var(--green)">100%</span>
      ${progressBar(100)}
      <p>🎉 You reached your target! ${goal.deposits.length} deposits, ${money(
      total
    )} saved.</p>`;
  } else {
    $("#detailBox").innerHTML = `
      <div class="detail-top"><h1>${escapeHtml(goal.name)}</h1>
        <span>${
          goal.deadline ? "Due " + formatDate(goal.deadline) : "No deadline"
        }</span></div>
      <span class="pct">${p}%</span>
      ${progressBar(p)}
      <p>${money(total)} saved of ${money(goal.target)} • ${money(
      goal.target - total
    )} remaining</p>`;
  }
  const sorted = [...goal.deposits].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  $("#history").innerHTML = sorted.length
    ? sorted
        .map(
          (d) =>
            `<li><div>${escapeHtml(d.note || "No note")}<small>${formatDate(
              d.createdAt
            )}</small></div><b>+${money(d.amount)}</b></li>`
        )
        .join("")
    : "<li>No deposits yet.</li>";
}
function announce(message) {
  $("#live").textContent = message;
}
function openGoalDialog(id = null) {
  editingId = id;
  const goal = goals.find((g) => g.id === id);
  $("#goalTitle").textContent = goal ? "Edit goal" : "New goal";
  $("#name").value = goal ? goal.name : "";
  $("#target").value = goal ? goal.target : "";
  $("#deadline").value = goal && goal.deadline ? goal.deadline : "";
  $("#nameErr").textContent = "";
  $("#targetErr").textContent = "";
  $("#goalDialog").showModal();
}
$("#goalForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("#name").value.trim();
  const target = Number($("#target").value);
  $("#nameErr").textContent = name ? "" : "Goal name is required.";
  $("#targetErr").textContent =
    target > 0 ? "" : "Enter a target amount greater than $0.";
  if (!name || !(target > 0)) return;
  const deadline = $("#deadline").value || null;
  if (editingId) {
    const goal = goals.find((g) => g.id === editingId);
    Object.assign(goal, { name, target, deadline });
    announce("Goal updated");
  } else {
    goals.push({
      id: "goal-" + Date.now(),
      name,
      target,
      deadline,
      createdAt: new Date().toISOString(),
      deposits: [],
    });
    announce("Goal created");
  }
  save();
  $("#goalDialog").close();
  render();
});
$("#depositForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const amount = Number($("#amount").value);
  if (!(amount > 0)) {
    $("#amountErr").textContent = "Amount must be greater than $0.";
    return;
  }
  const goal = goals.find((g) => g.id === openGoalId);
  goal.deposits.push({
    id: "dep-" + Date.now(),
    amount,
    note: $("#note").value.trim(),
    createdAt: new Date().toISOString(),
  });
  save();
  $("#depositDialog").close();
  announce("Deposit added");
  render();
});
$("#confirmDelete").addEventListener("click", () => {
  goals = goals.filter((g) => g.id !== openGoalId);
  openGoalId = null;
  save();
  $("#deleteDialog").close();
  announce("Goal deleted");
  render();
});
document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog || e.target.matches("[data-close]")) dialog.close();
  });
});
$("#newGoalBtn").addEventListener("click", () => openGoalDialog());
$("#filter").addEventListener("change", renderGoals);
$("#sort").addEventListener("change", renderGoals);
$("#goals").addEventListener("click", (e) => {
  if (e.target.closest("[data-new]")) return openGoalDialog();
  const card = e.target.closest("[data-id]");
  if (card) {
    openGoalId = card.dataset.id;
    render();
    window.scrollTo(0, 0);
  }
});
$("#backBtn").addEventListener("click", () => {
  openGoalId = null;
  render();
});
$("#editBtn").addEventListener("click", () => openGoalDialog(openGoalId));
$("#deleteBtn").addEventListener("click", () => $("#deleteDialog").showModal());
$("#depositBtn").addEventListener("click", () => {
  $("#amount").value = "";
  $("#note").value = "";
  $("#amountErr").textContent = "";
  $("#depositDialog").showModal();
});
init();
