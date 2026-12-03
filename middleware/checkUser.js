// Customer sessions are established with userId by routes/users.js.
const checkUser = (req, res, next) => {
  if (req.session && req.session.userId) return next();
  return res.redirect('/users/login');
};

module.exports = checkUser;
