var express = require('express');
var router = express.Router();
// var checkUser = require('../middleware/checkUser')
/* GET home page. */
router.get('/', function(req, res, next) {
  res.render('index', { title: 'RideOn' });
});

  router.get('/adminlogin', (req, res) => res.redirect('/admin/dashboard'));
   
        router.get('/adminhome', (req, res) => res.redirect('/admin/dashboard'));
        router.get('/addproducts', (req, res) => res.redirect('/admin/dashboard'));
          
router.get('/fleet', (req, res) => res.render('user/fleet'));
router.get('/taxi', (req, res) => res.render('user/taxi'));
router.get('/account', (req, res) => req.session && req.session.userId ? res.render('user/account') : res.redirect('/users/login'));

// Friendly public aliases for the customer pages.
router.get('/login', (req, res) => res.redirect('/users/login'));
router.get('/cart', (req, res) => res.redirect('/users/cart'));
router.get('/cars', (req, res) => res.redirect('/fleet'));
router.get('/carslist', (req, res) => res.redirect('/fleet'));
router.get('/About', (req, res) => res.redirect('/users/About'));
router.get('/admin/reset', (req, res) => res.render('admin/reset'));
router.get('/admin/setup', async (req, res, next) => { try { const Admin = require('../Models/adminModel'); if (await Admin.exists({})) return res.redirect('/admin/login'); return res.render('admin/setup'); } catch (error) { next(error); } });
router.get('/admin/login', (req, res) => res.render('admin/login'));
router.get('/admin/roles', (req, res) => res.render('admin/roles'));
router.get('/admin/dashboard', async (req, res, next) => {
  if (!req.session || req.session.role !== 'admin' || req.session.adminAuthenticated !== true || !req.session.adminId) return res.redirect('/admin/login');
  try {
    const active = await require('../Models/adminModel').exists({ _id: req.session.adminId, active: true });
    if (!active) return res.redirect('/admin/login');
    return res.render('admin/dashboard');
  } catch (error) { return next(error); }
});
router.get('/agent/login', (req, res) => res.render('agent/login'));
router.get('/driver/login', (req, res) => res.render('driver/login'));
router.get('/lender/login', (req, res) => res.render('lender/login'));
router.get('/lender/dashboard', async (req, res, next) => {
  if (!req.session || req.session.role !== 'lender' || !req.session.lenderId) return res.redirect('/lender/login');
  try {
    const active = await require('../Models/lenderModel').exists({ _id: req.session.lenderId, active: true });
    if (!active) return res.redirect('/lender/login');
    return res.render('lender/dashboard');
  } catch (error) { return next(error); }
});
router.get('/admin/lenders', async (req, res, next) => {
  if (!req.session || req.session.role !== 'admin' || req.session.adminAuthenticated !== true || !req.session.adminId) return res.redirect('/admin/login');
  try {
    const active = await require('../Models/adminModel').exists({ _id: req.session.adminId, active: true });
    if (!active) return res.redirect('/admin/login');
    return res.render('admin/lenders');
  } catch (error) { return next(error); }
});
router.get('/driver/dashboard', async (req, res, next) => {
  if (!req.session || req.session.role !== 'driver' || !req.session.driverId) return res.redirect('/driver/login');
  try {
    const active = await require('../Models/driverModel').exists({ _id: req.session.driverId, active: true });
    if (!active) return res.redirect('/driver/login');
    return res.render('driver/dashboard');
  } catch (error) { return next(error); }
});
router.get('/agent/dashboard', async (req, res, next) => {
  if (!req.session || req.session.role !== 'agent' || !req.session.agentId) return res.redirect('/agent/login');
  try {
    const active = await require('../Models/agentModel').exists({ _id: req.session.agentId, active: true });
    if (!active) return res.redirect('/agent/login');
    return res.render('agent/dashboard');
  } catch (error) { return next(error); }
});

module.exports = router;
