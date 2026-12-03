import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Setting from '../models/Setting.js';
import otpService from '../services/otpService.js';

const authController = {
  async showSetup(_req, res, next) {
    try {
      if (await User.count()) return res.redirect('/login');
      res.render('auth/setup', { title: 'Create DNS LLM Admin', error: null });
    } catch (error) { next(error); }
  },
  async setup(req, res, next) {
    const fullName = String(req.body.fullName || '').trim();
    const username = String(req.body.username || '').trim();
    const phone = String(req.body.phone || '').replace(/\D/g, '');
    const password = String(req.body.password || '');
    const apiKey = String(req.body.twofactor_api_key || '').trim();
    if (!fullName || !/^[a-zA-Z0-9_.-]{3,40}$/.test(username) || !/^[6-9]\d{9}$/.test(phone) || password.length < 8 || !apiKey) {
      return res.status(400).render('auth/setup', { title: 'Create DNS LLM Admin', error: 'Name, valid username, 10-digit mobile, password (minimum 8 characters), and 2Factor API key are required.' });
    }
    try {
      if (await User.count()) return res.redirect('/login');
      const passwordHash = await bcrypt.hash(password, 12);
      await User.create({ fullName, username, phone, passwordHash });
      await Setting.set('twofactor_api_key', apiKey);
      res.redirect('/login?created=1');
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).render('auth/setup', { title: 'Create DNS LLM Admin', error: 'This username is already registered.' });
      next(error);
    }
  },
  async showLogin(req, res, next) {
    try {
      if (!(await User.count())) return res.redirect('/setup');
      if (req.session.userId) return res.redirect('/');
      res.render('auth/login', { title: 'Sign in · DNS LLM', error: null, success: req.query.created ? 'Admin account created. Sign in to continue.' : null });
    } catch (error) { next(error); }
  },
  async login(req, res, next) {
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    try {
      const user = await User.findByUsername(username);
      if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) {
        return res.status(401).render('auth/login', { title: 'Sign in · DNS LLM', error: 'Invalid username or password.', success: null });
      }
      const otpSessionId = await otpService.send(user.phone);
      req.session.pendingLogin = { userId: user.id, fullName: user.full_name, username: user.username, phone: user.phone, otpSessionId, createdAt: Date.now() };
      res.redirect('/login/verify');
    } catch (error) {
      res.status(error.name === 'TimeoutError' ? 504 : 502).render('auth/login', { title: 'Sign in · DNS LLM', error: error.message, success: null });
    }
  },
  showVerify(req, res) {
    if (!req.session.pendingLogin) return res.redirect('/login');
    res.render('auth/verify', { title: 'Verify OTP · DNS LLM', error: null, phone: req.session.pendingLogin.phone });
  },
  async verify(req, res, next) {
    const pending = req.session.pendingLogin;
    const otp = String(req.body.otp || '').replace(/\D/g, '');
    if (!pending || Date.now() - pending.createdAt > 5 * 60 * 1000) {
      delete req.session.pendingLogin;
      return res.redirect('/login');
    }
    if (!/^\d{4,8}$/.test(otp)) return res.status(400).render('auth/verify', { title: 'Verify OTP · DNS LLM', error: 'Enter the OTP received on your phone.', phone: pending.phone });
    try {
      if (!(await otpService.verify(pending.otpSessionId, otp))) {
        return res.status(401).render('auth/verify', { title: 'Verify OTP · DNS LLM', error: 'OTP is incorrect or expired. Please try again.', phone: pending.phone });
      }
      req.session.regenerate((error) => {
        if (error) return next(error);
        req.session.userId = pending.userId;
        req.session.userName = pending.fullName;
        req.session.username = pending.username;
        req.session.save((saveError) => saveError ? next(saveError) : res.redirect('/'));
      });
    } catch (error) {
      res.status(502).render('auth/verify', { title: 'Verify OTP · DNS LLM', error: error.message, phone: pending.phone });
    }
  },
  logout(req, res, next) {
    req.session.destroy((error) => {
      if (error) return next(error);
      res.clearCookie('dnsllm.sid');
      res.redirect('/login');
    });
  }
};
export default authController;
