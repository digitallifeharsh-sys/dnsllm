import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';

const loginView = { title: 'Sign in · DNS LLM' };

export async function showSetup(_req, res, next) {
  try {
    if (await User.count()) return res.redirect('/login');
    res.render('auth/setup', { title: 'Create DNS LLM Admin', error: null });
  } catch (error) { next(error); }
}

export async function createAdmin(req, res, next) {
  const fullName = String(req.body.fullName || '').trim();
  const username = String(req.body.username || '').trim();
  const phone = String(req.body.phone || '').replace(/\D/g, '').slice(-10);
  const password = String(req.body.password || '');
  const apiKey = String(req.body.twofactor_api_key || '').trim();

  if (!fullName || !username || !/^[6-9]\d{9}$/.test(phone) || password.length < 8 || !apiKey) {
    return res.status(400).render('auth/setup', {
      title: 'Create DNS LLM Admin',
      error: 'Name, username, valid mobile, password (minimum 8 characters), and 2Factor API key are required.'
    });
  }

  try {
    if (await User.count()) return res.redirect('/login');
    await User.create({
      fullName, username, phone,
      passwordHash: await bcrypt.hash(password, 12),
      apiKey
    });
    res.redirect('/login?created=1');
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).render('auth/setup', {
        title: 'Create DNS LLM Admin',
        error: 'This username is already registered.'
      });
    }
    next(error);
  }
}

export async function showLogin(req, res, next) {
  try {
    if (!(await User.count())) return res.redirect('/setup');
    if (req.session.userId) return res.redirect('/');
    res.render('auth/login', {
      ...loginView,
      error: null,
      success: req.query.created ? 'Admin account created. Sign in to continue.' : null
    });
  } catch (error) { next(error); }
}

export async function login(req, res, next) {
  try {
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    const user = await User.findByUsername(username);

    if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).render('auth/login', {
        ...loginView, error: 'Invalid username or password.', success: null
      });
    }

    const apiKey = await User.getTwoFactorKey();
    if (!apiKey) {
      return res.status(503).render('auth/login', {
        ...loginView, error: '2Factor API key is not configured. Complete first-time setup.', success: null
      });
    }

    const response = await fetch(
      'https://2factor.in/API/V1/' + encodeURIComponent(apiKey) + '/SMS/' +
      encodeURIComponent('91' + user.phone) + '/AUTOGEN',
      { signal: AbortSignal.timeout(20000) }
    );
    const data = await response.json();

    if (!response.ok || data.Status !== 'Success' || !data.Details) {
      return res.status(502).render('auth/login', {
        ...loginView, error: 'Could not send OTP. Check your 2Factor account and mobile number.', success: null
      });
    }

    req.session.pendingLogin = {
      userId: user.id, fullName: user.full_name, username: user.username,
      phone: user.phone, otpSessionId: String(data.Details), createdAt: Date.now()
    };
    res.redirect('/login/verify');
  } catch (error) {
    if (error.name === 'TimeoutError') {
      return res.status(504).render('auth/login', {
        ...loginView, error: '2Factor request timed out. Please try again.', success: null
      });
    }
    next(error);
  }
}

export function showVerify(req, res) {
  if (!req.session.pendingLogin) return res.redirect('/login');
  res.render('auth/verify', {
    title: 'Verify OTP · DNS LLM', error: null, phone: req.session.pendingLogin.phone
  });
}

export async function verifyOtp(req, res, next) {
  const pending = req.session.pendingLogin;
  const otp = String(req.body.otp || '').replace(/\D/g, '');

  if (!pending || Date.now() - pending.createdAt > 5 * 60 * 1000) {
    delete req.session.pendingLogin;
    return res.status(401).redirect('/login');
  }
  if (!/^\d{4,8}$/.test(otp)) {
    return res.status(400).render('auth/verify', {
      title: 'Verify OTP · DNS LLM', error: 'Enter the OTP received on your phone.', phone: pending.phone
    });
  }

  try {
    const apiKey = await User.getTwoFactorKey();
    if (!apiKey) throw new Error('2Factor API key is not configured.');
    const response = await fetch(
      'https://2factor.in/API/V1/' + encodeURIComponent(apiKey) + '/SMS/VERIFY/' +
      encodeURIComponent(pending.otpSessionId) + '/' + encodeURIComponent(otp),
      { signal: AbortSignal.timeout(20000) }
    );
    const data = await response.json();

    if (!response.ok || data.Status !== 'Success' || data.Details !== 'OTP Matched') {
      return res.status(401).render('auth/verify', {
        title: 'Verify OTP · DNS LLM', error: 'OTP is incorrect or expired.', phone: pending.phone
      });
    }

    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.userId = pending.userId;
      req.session.userName = pending.fullName;
      req.session.username = pending.username;
      req.session.save((saveError) => {
        if (saveError) return next(saveError);
        res.redirect('/');
      });
    });
  } catch (error) {
    if (error.name === 'TimeoutError') {
      return res.status(504).render('auth/verify', {
        title: 'Verify OTP · DNS LLM', error: 'OTP verification timed out. Try again.', phone: pending.phone
      });
    }
    next(error);
  }
}

export function logout(req, res, next) {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('dnsllm.sid');
    res.redirect('/login');
  });
}
