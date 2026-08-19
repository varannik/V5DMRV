import express from 'express';
import microsoftSSOController from '../controllers/microsoftSSOController.js';

const router = express.Router();

router.get('/login', microsoftSSOController.initiateLogin);
router.get('/callback', microsoftSSOController.handleCallback);
router.get('/session', microsoftSSOController.getSessionData);
router.get('/config', microsoftSSOController.getConfig);

export default router;