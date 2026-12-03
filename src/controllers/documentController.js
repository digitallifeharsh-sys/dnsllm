import Document from '../models/Document.js';
const documentController = {
  async index(req, res, next) {
    try {
      const documents = await Document.listByUser(req.session.userId);
      res.render('documents/index', { title: 'Knowledge Documents', documents });
    } catch (error) { next(error); }
  },
  async upload(req, res, next) {
    if (!req.file) return res.status(400).json({ success: false, message: 'Select a PDF file.' });
    try {
      const documentId = await Document.create({
        userId: req.session.userId,
        originalName: req.file.originalname,
        storedName: req.file.filename,
        mimeType: req.file.mimetype,
        fileSize: req.file.size
      });
      res.status(201).json({ success: true, documentId, message: 'PDF uploaded. Text extraction and indexing are the next processing stage.' });
    } catch (error) { next(error); }
  }
};
export default documentController;
