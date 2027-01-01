// When to work out the notifications of new episodes (alerts.mjs): a while after the app opens, when the
// history and the dates are the newest, and after anything was watched.
const alertsBox = document.getElementById("alerts");
alertsBox.value = localStorage.getItem("alerts") ?? "on";
let planning;
function planSoon(ms) {
  clearTimeout(planning);
  planning = setTimeout(async () => {
    const { planAlerts } = await engine;
    planAlerts(alertsBox.value === "on", (id, title) => pickName(title, originals[id])).catch((err) => tell("log", `alerts: ${err}`));
  }, ms);
}
alertsBox.addEventListener("change", async () => {
  localStorage.setItem("alerts", alertsBox.value);
  planSoon(0);
  if (alertsBox.value === "off") return;
  const { allowed } = await fetch("/alerts").then((r) => r.json()).catch(() => ({}));
  if (allowed === false) notify("The iPhone does not let anichip notify you. Turn it on in Settings > Notifications > anichip.");
});
if (!testVideo) {
  planSoon(12000);
  addEventListener("focus", () => planSoon(5000));
}
