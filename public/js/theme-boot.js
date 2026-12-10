/* Chargé dans <head> avant l'affichage : applique le thème enregistré tout de suite,
   pour que le bon logo (doré en sombre, tricolore en clair) apparaisse sans clignotement.
   Enveloppé dans une fonction : aucune variable globale (app.js utilise déjà « t »). */
(function () {
  try {
    var theme = localStorage.getItem('lk_theme');
    if (theme === 'light' || theme === 'dark') document.documentElement.setAttribute('data-theme', theme);
  } catch (e) { /* stockage indisponible : thème sombre par défaut */ }
})();
