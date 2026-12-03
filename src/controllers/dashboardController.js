import Conversation from '../models/Conversation.js';
import Document from '../models/Document.js';
const dashboardController = {
  async index(req, res, next) {
    try {
      const [conversations, documents] = await Promise.all([
        Conversation.listByUser(req.session.userId),
        Document.listByUser(req.session.userId)
      ]);
      res.render('dashboard/index', { title: 'DNS LLM Dashboard', conversations, documents, currentUser: req.session.userName });
    } catch (error) { next(error); }
  }
};
export default dashboardController;
