import { Router } from 'express';
import documentController from '../controllers/documentController.js';
import { requireAuth } from '../middlewares/authMiddleware.js';
import { pdfUpload } from '../middlewares/uploadMiddleware.js';
const router = Router();
router.get('/documents', requireAuth, documentController.index);
router.post('/api/documents', requireAuth, pdfUpload.single('document'), documentController.upload);
export default router;
