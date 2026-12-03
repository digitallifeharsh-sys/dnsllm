import { Router } from 'express';
import authRoutes from './authRoutes.js';
import chatRoutes from './chatRoutes.js';
import documentRoutes from './documentRoutes.js';
const router = Router();
router.use(authRoutes);
router.use(chatRoutes);
router.use(documentRoutes);
export default router;
