import { Router } from 'express';
import chatController from '../controllers/chatController.js';
import { requireAuth } from '../middlewares/authMiddleware.js';
const router = Router();
router.get('/', requireAuth, chatController.showDashboard);
router.get('/chat/:id', requireAuth, chatController.showConversation);
router.post('/api/chat', requireAuth, chatController.sendMessage);
router.post('/api/conversations', requireAuth, chatController.createConversation);
export default router;
