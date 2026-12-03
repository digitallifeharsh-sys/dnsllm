import fs from 'node:fs/promises';
import Document from '../models/Document.js';
import ragService from '../services/ragService.js';
const documentController = {
  async index(req,res,next) {
    try { res.render('documents/index',{title:'Knowledge Documents',documents:await Document.listByUser(req.session.userId)}); }
    catch(error) { next(error); }
  },
  async upload(req,res,next) {
    if (!req.file) return res.status(400).json({success:false,message:'Select a PDF file.'});
    try {
      const documentId = await Document.create({userId:req.session.userId,originalName:req.file.originalname,storedName:req.file.filename,mimeType:req.file.mimetype,fileSize:req.file.size});
      res.status(202).json({success:true,documentId,message:'PDF uploaded. Text extraction and indexing started.'});
      try { await ragService.indexDocument(documentId,req.file.path); }
      catch(error) { await ragService.markFailed(documentId,error); console.error('PDF indexing failed:',error.message); }
    } catch(error) {
      if(req.file?.path) await fs.unlink(req.file.path).catch(()=>{});
      next(error);
    }
  }
};
export default documentController;
