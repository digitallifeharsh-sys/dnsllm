import session from 'express-session';
export const sessionMiddleware = session({
  name: 'dnsllm.sid',
  secret: process.env.SESSION_SECRET || 'change-this-development-secret-before-deploy',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000
  }
});
