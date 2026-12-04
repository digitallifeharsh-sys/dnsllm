import mongoose from 'mongoose';

export function showDashboard(req, res) {
  res.render('dashboard/index', {
    title: 'DNS LLM Dashboard',
    currentUser: req.session.userName || 'Admin',
    mongoConnected: mongoose.connection.readyState === 1
  });
}
