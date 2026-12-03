export function notFoundHandler(req, res) {
  res.status(404).render('errors/404', { title: 'Page not found' });
}
export function errorHandler(error, _req, res, _next) {
  console.error(error);
  if (res.headersSent) return;
  res.status(500).json({ success: false, message: 'Internal server error.' });
}
