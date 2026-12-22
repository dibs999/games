// Tasten auf dem Bildschirm, die schon beim Berühren reagieren, nicht erst beim Loslassen. So geht beim schnellen
// Tippen mit zwei Daumen kein Buchstabe verloren (ein "click" fällt aus, wenn sich zwei Berührungen überschneiden).
// Klicks ohne Berührung (Bildschirmleser, Enter auf einer Taste) funktionieren weiterhin.

export function bindKeys(container, selector, handler) {
  let handled = null; // Taste, deren "click" noch folgt und nicht doppelt zählen darf
  const release = () => {
    for (const key of container.querySelectorAll('.is-down')) key.classList.remove('is-down');
  };
  container.addEventListener('pointerdown', (event) => {
    const key = event.target.closest(selector);
    if (!key || key.disabled || event.button > 0) return;
    // Der Fokus bleibt, wo er ist (sonst würde Enter später diese Taste auslösen).
    event.preventDefault();
    handled = key;
    key.classList.add('is-down');
    handler(key);
  });
  container.addEventListener('pointerup', release);
  container.addEventListener('pointercancel', release);
  container.addEventListener('pointerleave', release);
  container.addEventListener('click', (event) => {
    const key = event.target.closest(selector);
    if (!key || key.disabled) return;
    const repeated = handled === key && event.detail > 0;
    handled = null;
    if (!repeated) handler(key);
  });
}
