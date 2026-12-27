if ('serviceWorker' in navigator) {
  try {
    navigator.serviceWorker.register('sw.js', {scope: './'}).catch(function () {});
  } catch (e) {}
}
