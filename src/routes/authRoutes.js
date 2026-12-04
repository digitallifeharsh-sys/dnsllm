import { Router } from 'express';
import {
  showSetup, createAdmin, showLogin, login, showVerify, verifyOtp, logout
} from '../controllers/authController.js';

const router = Router();

router.get('/setup', showSetup);
router.post('/setup', createAdmin);
router.get('/login', showLogin);
router.post('/login', login);
router.get('/login/verify', showVerify);
router.post('/login/verify', verifyOtp);
router.post('/logout', logout);

export default router;
