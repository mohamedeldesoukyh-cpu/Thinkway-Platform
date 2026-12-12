document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element) || event.defaultPrevented) return;
  const control = event.target.closest("[data-report-window-controls] :is(button, a)");
  const report = control?.closest("[data-analytics-print]");
  if (!control || !report) return;

  if (control.dataset.reportClose === "creator-card" && window.opener
    && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    window.close();
    return;
  }

  const mode = control.dataset.reportResize;
  if (!mode) return;
  report.dataset.reportWindow = report.dataset.reportWindow === mode ? "normal" : mode;
  for (const button of report.querySelectorAll("[data-report-resize]")) {
    const pressed = button.dataset.reportResize === report.dataset.reportWindow;
    const label = pressed ? "Restore report" : button.dataset.reportResize === "minimized" ? "Minimize report" : "Maximize report";
    button.setAttribute("aria-pressed", String(pressed));
    button.setAttribute("aria-label", label);
    button.title = label;
  }
});
