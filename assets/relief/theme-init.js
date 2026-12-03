// Тема до первой отрисовки, без вспышки: тот же выбор, что в приложении (localStorage "vc-theme").
{
  let savedTheme = null;
  try { savedTheme = localStorage.getItem('vc-theme'); } catch (e) { /* приватный режим */ }
  const dark = savedTheme ? savedTheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
