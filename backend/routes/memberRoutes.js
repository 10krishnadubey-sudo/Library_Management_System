const express = require('express');
const router = express.Router();
const memberController = require('../controllers/memberController');
const { requireMember } = require('../middleware/authMiddleware');

router.use(requireMember);

router.get('/dashboard', memberController.getDashboard);
router.get('/holds', memberController.getHolds);
router.post('/holds', memberController.createHold);
router.get('/fines', memberController.getFines);
router.get('/payments', memberController.getPayments);
router.get('/loans', memberController.getLoans);

module.exports = router;
