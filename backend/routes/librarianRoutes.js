const express = require('express');
const router = express.Router();
const librarianController = require('../controllers/librarianController');
const fineController = require('../controllers/fineController');
const paymentController = require('../controllers/paymentController');
const holdController = require('../controllers/holdController');
const { requireLibrarian } = require('../middleware/authMiddleware');

router.use(requireLibrarian);

// Member Approvals & Active Members
router.get('/pending-members', librarianController.getPendingMembers);
router.patch('/members/:id/approve', librarianController.approveMember);
router.get('/active-members', librarianController.getActiveMembers);

// Book Copies & Loans
router.get('/available-copies', librarianController.getAvailableCopies);
router.get('/active-loans', librarianController.getActiveLoans);

// Fines & Payments
router.get('/fines', fineController.getAllFines);
router.get('/unpaid-fines', fineController.getUnpaidFines);
router.get('/payments', paymentController.getAllPayments);
router.post('/fines/:id/pay', paymentController.recordPayment);

// Holds & Reservations
router.get('/hold-members', librarianController.getHoldMembers);
router.get('/hold-books', librarianController.getHoldBooks);
router.get('/holds', librarianController.getAllHolds);
router.post('/holds', librarianController.createHold);
router.post('/holds/:id/collect', holdController.confirmCollection);

module.exports = router;
