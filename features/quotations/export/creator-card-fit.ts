/** Runs after report fonts and images settle, in both preview and PDF Chromium. */
export const CREATOR_CARD_FIT_SCRIPT = `
const oversized = [];
document.querySelectorAll('.page').forEach(page => {
  const footer = page.querySelector('footer');
  if (!footer) return;
  const boundary = footer.getBoundingClientRect().top - 8;
  page.querySelectorAll('.creator-card, .creator-list-row, .proposal-option-total').forEach(card => {
    if (card.getBoundingClientRect().bottom > boundary) {
      oversized.push(card.querySelector('.creator-name')?.textContent || 'Creator');
    }
  });
});
if (oversized.length) {
  const message = 'Description does not fit the creator card: ' + [...new Set(oversized)].join(', ') + '. Close preview and shorten the service descriptions. The original card and photo sizes have been preserved.';
  document.documentElement.setAttribute('data-report-layout-error', message);
  const notice = document.createElement('div');
  notice.setAttribute('role','alert');
  notice.style.cssText = 'padding:32px;margin:32px;background:white;color:#080642;border-radius:12px;font:16px/1.5 sans-serif;';
  notice.textContent = message;
  document.body.querySelectorAll('.page').forEach(page => page.style.display = 'none');
  document.body.prepend(notice);
}
`;
