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
router.get('/admin/setup', async (req, res, next) => { try { const Admin = require('../Models/adminModel'); if (await Admin.exists({})) return res.redirect('/admin/login'); return res.render('admin/setup'); } catch (error) { next(error); } });
router.get('/admin/login', (req, res) => res.render('admin/login'));
router.get('/admin/dashboard', (req, res) => req.session && req.session.role === 'admin' && req.session.adminAuthenticated ? res.render('admin/dashboard') : res.redirect('/admin/login'));
router.get('/agent/login', (req, res) => res.render('agent/login'));
router.get('/driver/login', (req, res) => res.render('driver/login'));
router.get('/driver/dashboard', (req, res) => req.session && req.session.role === 'driver' && req.session.driverId ? res.render('driver/dashboard') : res.redirect('/driver/login'));
router.get('/agent/dashboard', (req, res) => res.render('agent/dashboard'));

module.exports = router;
