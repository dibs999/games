// Design vor dem ersten Zeichnen setzen, damit die Seite nicht kurz hell aufblitzt.
// Klassisches Skript (kein Modul), wird im <head> eingebunden.

// Farbe der Browserleiste je Spiel: [hell, dunkel], passend zu --game und --night in style.css.
window.pageColors = {
  wordle: ['#b9a4ff', '#1d1735'],
  sudoku: ['#74b6ff', '#0f2039'],
  crossword: ['#ffd02f', '#262009'],
  numbers: ['#ff7d5c', '#33150d'],
  suika: ['#4fd6b8', '#092d27'],
}[document.documentElement.dataset.game] || ['#ffffff', '#15141b'];

try {
  var theme = localStorage.getItem('wordle-de:theme');
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (meta) {
      meta.content = window.pageColors[theme === 'dark' ? 1 : 0];
    });
  }
  if (localStorage.getItem('wordle-de:contrast') === '1') document.documentElement.dataset.contrast = 'high';
} catch (e) {}
